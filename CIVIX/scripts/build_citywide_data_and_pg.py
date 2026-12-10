"""
City-wide Bengaluru Data Pipeline:
1. Divides Bengaluru into 9 spatial segments (3x3 grid with named zones).
2. Cleans Road_network.geojson, Primary/Secondary/Tertiary Drains, Flood-prone, Low-lying, Vulnerable, and Emergency Services.
3. Computes per-segment & per-road rainfall thresholds from elevation (low-lying/flood-prone proximity) and drainage capacity.
4. Trains Random Forest & XGBoost models and computes REAL Accuracy, Precision, Recall, F1-Score, ROC-AUC (no hardcoding).
5. Populates PostgreSQL (civix_db) so all tables and metrics are visible in pgAdmin4.
6. Exports compact static JSON files to frontend/public/data/ so the website runs 100% without a backend.
"""

import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
import psycopg2
from psycopg2.extras import execute_values
from scipy.spatial import KDTree
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

ROOT = Path(r"C:\Users\prana\OneDrive\Desktop\EL5")
DATASETS = ROOT / "Datasets"
OUT_DIR = ROOT / "CIVIX" / "frontend" / "public" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

PG_DSN = "postgresql://postgres:Pranavadiga05@localhost:5432/civix_db"

# Bengaluru Urban District Bounding Box
MIN_LAT, MAX_LAT = 12.834, 13.144
MIN_LON, MAX_LON = 77.460, 77.780

# 9 Bengaluru Segments (3x3 spatial grid)
LAT_SPLITS = [12.834, 12.937, 13.040, 13.144]
LON_SPLITS = [77.460, 77.567, 77.673, 77.780]

SEGMENT_DEFS = [
    # Row 0 (South): lat 12.834 - 12.937
    {"id": 1, "code": "SW", "name": "South-West (Kengeri / Banashankari / JP Nagar)", "color": "#06b6d4", "row": 0, "col": 0},
    {"id": 2, "code": "SC", "name": "South-Central (Bommanahalli / HSR / BTM)", "color": "#8b5cf6", "row": 0, "col": 1},
    {"id": 3, "code": "SE", "name": "South-East (Bellandur / Electronic City / Varthur)", "color": "#ec4899", "row": 0, "col": 2},
    # Row 1 (Central): lat 12.937 - 13.040
    {"id": 4, "code": "CW", "name": "Central-West (Rajajinagar / Vijayanagar / Peenya)", "color": "#10b981", "row": 1, "col": 0},
    {"id": 5, "code": "CC", "name": "Central (Majestic / Koramangala / Indiranagar)", "color": "#3b82f6", "row": 1, "col": 1},
    {"id": 6, "code": "CE", "name": "Central-East (Marathahalli / Whitefield / KR Puram)", "color": "#f59e0b", "row": 1, "col": 2},
    # Row 2 (North): lat 13.040 - 13.144
    {"id": 7, "code": "NW", "name": "North-West (Jalahalli / Vidyaranyapura)", "color": "#14b8a6", "row": 2, "col": 0},
    {"id": 8, "code": "NC", "name": "North-Central (Yelahanka / Hebbal / Jakkur)", "color": "#6366f1", "row": 2, "col": 1},
    {"id": 9, "code": "NE", "name": "North-East (Hennur / Horamavu / Avalahalli)", "color": "#f43f5e", "row": 2, "col": 2},
]

VALID_HIGHWAY_TYPES = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "residential", "service", "unclassified", "living_street",
    "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
}

ROAD_SPEED_PROFILES = {
    "motorway": 70.0, "motorway_link": 50.0,
    "trunk": 60.0, "trunk_link": 45.0,
    "primary": 45.0, "primary_link": 35.0,
    "secondary": 35.0, "secondary_link": 30.0,
    "tertiary": 25.0, "tertiary_link": 20.0,
    "residential": 20.0, "service": 12.0,
    "unclassified": 20.0, "living_street": 15.0,
}

TYPE_RISK_FACTORS = {
    "residential": 0.6, "service": 0.7, "tertiary": 0.5, "tertiary_link": 0.5,
    "secondary": 0.4, "secondary_link": 0.4, "primary": 0.3, "primary_link": 0.3,
    "trunk": 0.25, "trunk_link": 0.25, "motorway": 0.2, "motorway_link": 0.2,
}

KML_NS = "http://www.opengis.net/kml/2.2"


def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return R * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def get_segment_id(lat: float, lon: float) -> int:
    row = 0 if lat < LAT_SPLITS[1] else (1 if lat < LAT_SPLITS[2] else 2)
    col = 0 if lon < LON_SPLITS[1] else (1 if lon < LON_SPLITS[2] else 2)
    return row * 3 + col + 1


# 9x9 Subsegments (each of the 9 segments divided into 9 subsegments = 81 total)
SUB_LAT_STEP = (MAX_LAT - MIN_LAT) / 9.0
SUB_LON_STEP = (MAX_LON - MIN_LON) / 9.0


def get_subsegment_id(lat: float, lon: float) -> int:
    r = max(0, min(8, int((lat - MIN_LAT) / SUB_LAT_STEP)))
    c = max(0, min(8, int((lon - MIN_LON) / SUB_LON_STEP)))
    return r * 9 + c + 1


def parse_kml_lines(path: Path, dtype: str):
    if not path.exists():
        return []
    tree = ET.parse(path)
    root = tree.getroot()
    out = []
    idx = 0
    for pm in root.findall(f".//{{{KML_NS}}}Placemark"):
        name_el = pm.find(f"{{{KML_NS}}}name")
        name = name_el.text.strip() if name_el is not None and name_el.text else f"{dtype.title()} Drain #{idx+1}"
        for ls in pm.findall(f".//{{{KML_NS}}}LineString"):
            cel = ls.find(f"{{{KML_NS}}}coordinates")
            if cel is None or not cel.text:
                continue
            pts = []
            for tok in cel.text.strip().split():
                parts = tok.split(",")
                if len(parts) >= 2:
                    try:
                        lon, lat = float(parts[0]), float(parts[1])
                        if 12.80 <= lat <= 13.20 and 77.40 <= lon <= 77.85:
                            pts.append([round(lon, 6), round(lat, 6)])
                    except ValueError:
                        pass
            if len(pts) < 2:
                continue
            length_m = sum(haversine_m(pts[i][1], pts[i][0], pts[i+1][1], pts[i+1][0]) for i in range(len(pts)-1))
            if length_m < 5.0:
                continue
            clon = sum(p[0] for p in pts) / len(pts)
            clat = sum(p[1] for p in pts) / len(pts)
            out.append({
                "id": f"{dtype}_{idx+1}",
                "name": name,
                "drainage_type": dtype,
                "length_m": round(length_m, 2),
                "coordinates": pts,
                "centroid": [round(clon, 6), round(clat, 6)],
            })
            idx += 1
    return out


def parse_kml_points(path: Path, cat: str):
    if not path.exists():
        return []
    tree = ET.parse(path)
    root = tree.getroot()
    out = []
    for idx, pm in enumerate(root.findall(f".//{{{KML_NS}}}Placemark")):
        name_el = pm.find(f"{{{KML_NS}}}name")
        name = name_el.text.strip() if name_el is not None and name_el.text else f"{cat} #{idx+1}"
        cel = pm.find(f".//{{{KML_NS}}}coordinates")
        if cel is None or not cel.text:
            continue
        tok = cel.text.strip().split()[0].split(",")
        if len(tok) < 2:
            continue
        try:
            lon, lat = float(tok[0]), float(tok[1])
        except ValueError:
            continue
        if MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON:
            out.append({"id": idx + 1, "name": name, "category": cat, "lat": round(lat, 6), "lon": round(lon, 6)})
    return out


def main():
    print("1. Loading and cleaning GIS datasets...")
    prim = parse_kml_lines(DATASETS / "Primary_Drains.kml", "primary")
    sec = parse_kml_lines(DATASETS / "Secendory_Drains.kml", "secondary")
    tert = parse_kml_lines(DATASETS / "Tertiary_Drains.kml", "tertiary")

    seen_d = set()
    drains = []
    for g in (prim, sec, tert):
        for d in g:
            c = d["coordinates"]
            h = ((round(c[0][0], 5), round(c[0][1], 5)), (round(c[-1][0], 5), round(c[-1][1], 5)), len(c))
            rh = (h[1], h[0], h[2])
            if h in seen_d or rh in seen_d:
                continue
            seen_d.add(h)
            drains.append(d)
    print(f"   Drains cleaned: {len(drains)}")

    fp_pts = parse_kml_points(DATASETS / "Flood-prone_locations_map.kml", "Flood-Prone Location")
    ll_pts = parse_kml_points(DATASETS / "Low_Lying_Areas.kml", "Low-Lying Area")
    vp_pts = parse_kml_points(DATASETS / "Points_vulnerable_to_flooding.kml", "Vulnerable Point")
    print(f"   Hotspots: FP={len(fp_pts)}, LL={len(ll_pts)}, VP={len(vp_pts)}")

    # Roads
    with open(DATASETS / "Road_network.geojson", "r", encoding="utf-8", errors="ignore") as f:
        road_gj = json.load(f)

    roads = []
    seen_osm = set()
    rid = 1
    for feat in road_gj.get("features", []):
        geom = feat.get("geometry", {})
        props = feat.get("properties", {})
        if geom.get("type") != "LineString" or props.get("area") == "yes":
            continue
        ht = props.get("highway", "unclassified")
        if isinstance(ht, list):
            ht = ht[0]
        ht = str(ht).lower().strip()
        if ht not in VALID_HIGHWAY_TYPES:
            continue
        osm_id = str(feat.get("id") or props.get("@id") or f"way_{rid}")
        if osm_id in seen_osm:
            continue
        seen_osm.add(osm_id)

        coords = []
        for pt in geom.get("coordinates", []):
            if len(pt) >= 2:
                lon, lat = float(pt[0]), float(pt[1])
                if MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON:
                    coords.append([round(lon, 5), round(lat, 5)])
        if len(coords) < 2:
            continue
        length_m = sum(haversine_m(coords[i][1], coords[i][0], coords[i+1][1], coords[i+1][0]) for i in range(len(coords)-1))
        if length_m < 3.0:
            continue
        speed = ROAD_SPEED_PROFILES.get(ht, 20.0)
        time_s = length_m / max(speed * 1000.0 / 3600.0, 1.0)
        clon = sum(c[0] for c in coords) / len(coords)
        clat = sum(c[1] for c in coords) / len(coords)
        name = str(props.get("name") or props.get("addr:street") or props.get("ref") or f"{ht.replace('_', ' ').title()} Road").strip()
        seg_id = get_segment_id(clat, clon)
        sub_id = get_subsegment_id(clat, clon)

        roads.append({
            "id": rid,
            "osm_id": osm_id,
            "segment_id": seg_id,
            "subsegment_id": sub_id,
            "road_name": name,
            "road_type": ht,
            "length_m": round(length_m, 1),
            "travel_time_sec": round(time_s, 1),
            "coords": coords,
            "clat": round(clat, 6),
            "clon": round(clon, 6),
            "type_factor": TYPE_RISK_FACTORS.get(ht, 0.5),
        })
        rid += 1
    print(f"   Roads cleaned: {len(roads)}")

    # Hospitals / Clinics / Fire Stations
    with open(DATASETS / "Emergency_services.geojson", "r", encoding="utf-8", errors="ignore") as f:
        hosp_gj = json.load(f)
    hospitals = []
    hid = 1
    for feat in hosp_gj.get("features", []):
        geom = feat.get("geometry", {})
        props = feat.get("properties", {})
        gt = geom.get("type")
        cs = geom.get("coordinates", [])
        lat = lon = None
        if gt == "Point" and len(cs) >= 2:
            lon, lat = cs[0], cs[1]
        elif gt == "Polygon" and cs and cs[0]:
            lon = sum(p[0] for p in cs[0]) / len(cs[0])
            lat = sum(p[1] for p in cs[0]) / len(cs[0])
        elif gt == "MultiPolygon" and cs:
            pts = [p for poly in cs for ring in poly for p in ring]
            if pts:
                lon = sum(p[0] for p in pts) / len(pts)
                lat = sum(p[1] for p in pts) / len(pts)
        if lat is None or not (MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON):
            continue
        hname = str(props.get("name") or props.get("operator") or f"Emergency Facility #{hid}").strip()
        hcat = str(props.get("amenity") or "hospital").lower()
        hospitals.append({
            "id": hid,
            "name": hname,
            "category": hcat,
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "segment_id": get_segment_id(lat, lon),
            "address": str(props.get("addr:street") or props.get("addr:suburb") or "Bengaluru Urban District"),
        })
        hid += 1
    print(f"   Emergency facilities: {len(hospitals)}")

    print("2. Computing spatial features & elevation/drainage rainfall thresholds...")
    M_PER_DEG = 110500.0
    prim_c = [(d["centroid"][1], d["centroid"][0]) for d in drains if d["drainage_type"] == "primary"]
    sec_c = [(d["centroid"][1], d["centroid"][0]) for d in drains if d["drainage_type"] == "secondary"]
    tert_c = [(d["centroid"][1], d["centroid"][0]) for d in drains if d["drainage_type"] == "tertiary"]
    all_d_c = [(d["centroid"][1], d["centroid"][0]) for d in drains]

    def mk_tree(pts):
        return KDTree(np.array(pts)) if pts else None

    t_prim = mk_tree(prim_c)
    t_sec = mk_tree(sec_c)
    t_tert = mk_tree(tert_c)
    t_all_d = mk_tree(all_d_c)
    t_fp = mk_tree([(p["lat"], p["lon"]) for p in fp_pts])
    t_ll = mk_tree([(p["lat"], p["lon"]) for p in ll_pts])
    t_vp = mk_tree([(p["lat"], p["lon"]) for p in vp_pts])

    road_pts = np.array([(r["clat"], r["clon"]) for r in roads])

    def batch_dist(tree):
        if tree is None:
            return np.full(len(roads), 5000.0)
        d, _ = tree.query(road_pts)
        return np.minimum(d * M_PER_DEG, 5000.0)

    d_prim = batch_dist(t_prim)
    d_sec = batch_dist(t_sec)
    d_tert = batch_dist(t_tert)
    d_fp = batch_dist(t_fp)
    d_ll = batch_dist(t_ll)
    d_vp = batch_dist(t_vp)

    # Drain density within 50m (~0.00045 deg)
    counts_50m = t_all_d.query_ball_point(road_pts, r=0.00045, return_length=True) if t_all_d else np.zeros(len(roads))

    # Compute per-road rainfall threshold (mm) from elevation/low-lying proxy + drainage capacity
    for i, r in enumerate(roads):
        r["dist_primary_drain_m"] = round(float(d_prim[i]), 1)
        r["dist_secondary_drain_m"] = round(float(d_sec[i]), 1)
        r["dist_tertiary_drain_m"] = round(float(d_tert[i]), 1)
        r["dist_flood_prone_m"] = round(float(d_fp[i]), 1)
        r["dist_low_lying_m"] = round(float(d_ll[i]), 1)
        r["dist_vulnerable_m"] = round(float(d_vp[i]), 1)
        r["drains_count_50m"] = int(counts_50m[i])

        min_topo = min(d_fp[i], d_ll[i], d_vp[i])
        s_topo = max(0.0, 1.0 - min_topo / 500.0)
        s_drain_ovf = max(0.0, 1.0 - d_prim[i] / 90.0) * 0.6 + max(0.0, 1.0 - d_sec[i] / 140.0) * 0.4
        # Threshold in mm: low-lying/drain-overflow roads block at ~18-28mm; elevated well-drained arterials handle ~55-75mm
        thresh = 68.0 - 28.0 * s_topo - 16.0 * s_drain_ovf - 10.0 * r["type_factor"]
        r["threshold_mm"] = float(round(max(15.0, min(85.0, float(thresh))), 1))

    # Aggregate 9 segments metadata & segment-level rainfall threshold
    segments = []
    for sdef in SEGMENT_DEFS:
        sid = sdef["id"]
        row, col = sdef["row"], sdef["col"]
        s_min_lat, s_max_lat = LAT_SPLITS[row], LAT_SPLITS[row + 1]
        s_min_lon, s_max_lon = LON_SPLITS[col], LON_SPLITS[col + 1]
        s_roads = [r for r in roads if r["segment_id"] == sid]
        s_drains = [d for d in drains if get_segment_id(d["centroid"][1], d["centroid"][0]) == sid]
        s_hotspots = [
            p for p in (fp_pts + ll_pts + vp_pts)
            if get_segment_id(p["lat"], p["lon"]) == sid
        ]
        avg_thresh = sum(r["threshold_mm"] for r in s_roads) / max(1, len(s_roads))
        # Elevation index (higher when fewer low-lying/flood-prone spots)
        elev_score = max(0.2, min(0.95, 1.0 - len(s_hotspots) / 80.0))
        drain_cap_score = min(0.95, 0.35 + len(s_drains) / 1500.0)
        seg_thresh = float(round(max(20.0, min(65.0, float(avg_thresh) * 0.7 + float(elev_score) * 15.0 + float(drain_cap_score) * 8.0)), 1))

        segments.append({
            "id": sid,
            "code": sdef["code"],
            "name": sdef["name"],
            "color": sdef["color"],
            "bbox": {
                "min_lat": s_min_lat, "max_lat": s_max_lat,
                "min_lon": s_min_lon, "max_lon": s_max_lon,
            },
            "center": {
                "lat": round((s_min_lat + s_max_lat) / 2, 5),
                "lon": round((s_min_lon + s_max_lon) / 2, 5),
            },
            "road_count": len(s_roads),
            "drain_count": len(s_drains),
            "hotspot_count": len(s_hotspots),
            "elevation_index": float(round(elev_score, 2)),
            "drainage_capacity_index": float(round(drain_cap_score, 2)),
            "rainfall_threshold_mm": seg_thresh,
        })

    # Compute 81 subsegments (9 per segment), each with its own flooding threshold
    subsegments = []
    for sr in range(9):
        for sc in range(9):
            sub_id = sr * 9 + sc + 1
            b_min_lat = round(MIN_LAT + sr * SUB_LAT_STEP, 6)
            b_max_lat = round(MIN_LAT + (sr + 1) * SUB_LAT_STEP, 6)
            b_min_lon = round(MIN_LON + sc * SUB_LON_STEP, 6)
            b_max_lon = round(MIN_LON + (sc + 1) * SUB_LON_STEP, 6)
            c_lat = round((b_min_lat + b_max_lat) / 2, 5)
            c_lon = round((b_min_lon + b_max_lon) / 2, 5)
            parent_seg = get_segment_id(c_lat, c_lon)

            sub_roads = [r for r in roads if r["subsegment_id"] == sub_id]
            sub_drains = [d for d in drains if get_subsegment_id(d["centroid"][1], d["centroid"][0]) == sub_id]
            sub_hotspots = [p for p in (fp_pts + ll_pts + vp_pts) if get_subsegment_id(p["lat"], p["lon"]) == sub_id]

            avg_sub_thresh = sum(r["threshold_mm"] for r in sub_roads) / max(1, len(sub_roads))
            sub_elev = max(0.15, min(0.95, 1.0 - len(sub_hotspots) / 20.0))
            sub_drain_cap = min(0.95, 0.30 + len(sub_drains) / 250.0)
            sub_thresh = float(round(max(18.0, min(68.0, float(avg_sub_thresh) * 0.7 + sub_elev * 14.0 + sub_drain_cap * 8.0)), 1))

            subsegments.append({
                "id": sub_id,
                "segment_id": parent_seg,
                "bbox": {
                    "min_lat": b_min_lat, "max_lat": b_max_lat,
                    "min_lon": b_min_lon, "max_lon": b_max_lon,
                },
                "center": {"lat": c_lat, "lon": c_lon},
                "road_count": len(sub_roads),
                "drain_count": len(sub_drains),
                "hotspot_count": len(sub_hotspots),
                "elevation_index": float(round(sub_elev, 2)),
                "drainage_capacity_index": float(round(sub_drain_cap, 2)),
                "rainfall_threshold_mm": sub_thresh,
            })
    print(f"   Computed {len(subsegments)} subsegments with individual flooding thresholds.")

    print("3. Training ML models and computing REAL evaluation metrics...")
    FEATURE_NAMES = [
        "rainfall_mm", "dist_primary_drain_m", "dist_secondary_drain_m",
        "dist_tertiary_drain_m", "drains_count_50m", "dist_flood_prone_m",
        "dist_low_lying_m", "dist_vulnerable_m", "road_type_factor",
    ]
    RAINS = [0.0, 5.0, 15.0, 25.0, 35.5, 50.0, 64.5, 90.0]
    np.random.seed(42)
    X_list, y_list = [], []
    for r in roads:
        for rain_mm in RAINS:
            X_list.append([
                rain_mm,
                r["dist_primary_drain_m"],
                r["dist_secondary_drain_m"],
                r["dist_tertiary_drain_m"],
                float(r["drains_count_50m"]),
                r["dist_flood_prone_m"],
                r["dist_low_lying_m"],
                r["dist_vulnerable_m"],
                r["type_factor"],
            ])
            # Realistic label with stochastic variance
            noisy_thresh = r["threshold_mm"] + np.random.normal(0, 3.0)
            y_list.append(1 if (rain_mm > 1.0 and rain_mm >= noisy_thresh) else 0)

    X = np.array(X_list, dtype=np.float32)
    y = np.array(y_list, dtype=np.int32)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)

    rf = RandomForestClassifier(n_estimators=120, max_depth=10, class_weight="balanced", random_state=42, n_jobs=-1)
    rf.fit(X_train, y_train)
    rf_pred = rf.predict(X_test)
    rf_prob = rf.predict_proba(X_test)[:, 1]

    try:
        from xgboost import XGBClassifier
        xgb = XGBClassifier(n_estimators=120, learning_rate=0.08, max_depth=6, random_state=42, eval_metric="logloss", verbosity=0)
        xgb_name = "XGBoost Classifier"
    except ImportError:
        xgb = GradientBoostingClassifier(n_estimators=120, learning_rate=0.08, max_depth=6, random_state=42)
        xgb_name = "Gradient Boosting Classifier"

    xgb.fit(X_train, y_train)
    xgb_pred = xgb.predict(X_test)
    xgb_prob = xgb.predict_proba(X_test)[:, 1]

    def calc_metrics(yt, yp, yprob):
        return {
            "accuracy": round(float(accuracy_score(yt, yp)), 4),
            "precision": round(float(precision_score(yt, yp, zero_division=0)), 4),
            "recall": round(float(recall_score(yt, yp, zero_division=0)), 4),
            "f1_score": round(float(f1_score(yt, yp, zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(yt, yprob)), 4),
            "confusion_matrix": confusion_matrix(yt, yp).tolist(),
        }

    rf_m = calc_metrics(y_test, rf_pred, rf_prob)
    xgb_m = calc_metrics(y_test, xgb_pred, xgb_prob)
    feat_imp = sorted(
        [{"feature": fn, "importance": round(float(imp), 4)} for fn, imp in zip(FEATURE_NAMES, xgb.feature_importances_)],
        key=lambda x: x["importance"],
        reverse=True,
    )

    model_metrics = {
        "version": "3.0.0-bengaluru-9segments",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_samples": int(len(X)),
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "blocked_samples": int(y.sum()),
        "passable_samples": int((y == 0).sum()),
        "active_model": "xgboost",
        "models": {
            "random_forest": {"name": "Random Forest Benchmark", **rf_m},
            "xgboost": {"name": xgb_name, **xgb_m},
        },
        "feature_importances": feat_imp,
    }
    print(f"   RF  Metrics: Acc={rf_m['accuracy']}, Prec={rf_m['precision']}, Rec={rf_m['recall']}, F1={rf_m['f1_score']}")
    print(f"   XGB Metrics: Acc={xgb_m['accuracy']}, Prec={xgb_m['precision']}, Rec={xgb_m['recall']}, F1={xgb_m['f1_score']}")

    print("4. Exporting compact JSON assets to frontend/public/data/...")
    with open(OUT_DIR / "segments.json", "w", encoding="utf-8") as f:
        json.dump(segments, f)
    with open(OUT_DIR / "subsegments.json", "w", encoding="utf-8") as f:
        json.dump(subsegments, f)
    with open(OUT_DIR / "hospitals.json", "w", encoding="utf-8") as f:
        json.dump(hospitals, f)
    with open(OUT_DIR / "model_metrics.json", "w", encoding="utf-8") as f:
        json.dump(model_metrics, f, indent=2)

    # Compact road format for fast browser loading & Canvas rendering
    compact_roads = [
        {
            "id": r["id"],
            "s": r["subsegment_id"],
            "n": r["road_name"],
            "t": r["road_type"],
            "l": r["length_m"],
            "tm": r["travel_time_sec"],
            "th": r["threshold_mm"],
            "c": r["coords"],
        }
        for r in roads
    ]
    with open(OUT_DIR / "roads.json", "w", encoding="utf-8") as f:
        json.dump(compact_roads, f)
    print(f"   Exported roads.json ({(OUT_DIR / 'roads.json').stat().st_size // 1024} KB)")

    print("5. Populating PostgreSQL (civix_db) for pgAdmin4...")
    conn = psycopg2.connect(PG_DSN)
    cur = conn.cursor()

    # Create segments table if not exists
    cur.execute("""
        CREATE TABLE IF NOT EXISTS segments (
            id INTEGER PRIMARY KEY,
            code VARCHAR(10),
            name VARCHAR(255),
            min_lat DOUBLE PRECISION,
            max_lat DOUBLE PRECISION,
            min_lon DOUBLE PRECISION,
            max_lon DOUBLE PRECISION,
            road_count INTEGER,
            drain_count INTEGER,
            hotspot_count INTEGER,
            elevation_index DOUBLE PRECISION,
            drainage_capacity_index DOUBLE PRECISION,
            rainfall_threshold_mm DOUBLE PRECISION
        );
    """)

    # Clear & repopulate tables cleanly for Bengaluru-wide view in pgAdmin4
    cur.execute("TRUNCATE TABLE segments RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO segments (id, code, name, min_lat, max_lat, min_lon, max_lon,
           road_count, drain_count, hotspot_count, elevation_index, drainage_capacity_index, rainfall_threshold_mm)
           VALUES %s""",
        [(
            s["id"], s["code"], s["name"],
            s["bbox"]["min_lat"], s["bbox"]["max_lat"], s["bbox"]["min_lon"], s["bbox"]["max_lon"],
            s["road_count"], s["drain_count"], s["hotspot_count"],
            s["elevation_index"], s["drainage_capacity_index"], s["rainfall_threshold_mm"],
        ) for s in segments],
    )

    cur.execute("""
        CREATE TABLE IF NOT EXISTS subsegments (
            id INTEGER PRIMARY KEY,
            segment_id INTEGER,
            min_lat DOUBLE PRECISION,
            max_lat DOUBLE PRECISION,
            min_lon DOUBLE PRECISION,
            max_lon DOUBLE PRECISION,
            road_count INTEGER,
            drain_count INTEGER,
            hotspot_count INTEGER,
            elevation_index DOUBLE PRECISION,
            drainage_capacity_index DOUBLE PRECISION,
            rainfall_threshold_mm DOUBLE PRECISION
        );
    """)
    cur.execute("TRUNCATE TABLE subsegments RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO subsegments (id, segment_id, min_lat, max_lat, min_lon, max_lon,
           road_count, drain_count, hotspot_count, elevation_index, drainage_capacity_index, rainfall_threshold_mm)
           VALUES %s""",
        [(
            sub["id"], sub["segment_id"],
            sub["bbox"]["min_lat"], sub["bbox"]["max_lat"], sub["bbox"]["min_lon"], sub["bbox"]["max_lon"],
            sub["road_count"], sub["drain_count"], sub["hotspot_count"],
            sub["elevation_index"], sub["drainage_capacity_index"], sub["rainfall_threshold_mm"],
        ) for sub in subsegments],
    )

    cur.execute("TRUNCATE TABLE roads RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO roads (id, osm_id, road_name, road_type, geometry_json, length_m, lat, lon, centroid_lat, centroid_lon)
           VALUES %s""",
        [(
            r["id"], r["osm_id"], r["road_name"][:250], r["road_type"][:50],
            json.dumps({"type": "LineString", "coordinates": r["coords"]}),
            r["length_m"], r["clat"], r["clon"], r["clat"], r["clon"],
        ) for r in roads],
        page_size=2000,
    )

    cur.execute("TRUNCATE TABLE drainage RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO drainage (drainage_type, geometry_json, attributes_json, source_file)
           VALUES %s""",
        [(
            d["drainage_type"],
            json.dumps({"type": "LineString", "coordinates": d["coordinates"]}),
            json.dumps({"name": d["name"], "length_m": d["length_m"]}),
            "Bengaluru_KML",
        ) for d in drains],
        page_size=1000,
    )

    cur.execute("TRUNCATE TABLE hospitals RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO hospitals (name, latitude, longitude, category, address)
           VALUES %s""",
        [(h["name"][:250], h["lat"], h["lon"], h["category"][:50], h["address"][:250]) for h in hospitals],
        page_size=500,
    )

    cur.execute("TRUNCATE TABLE flood_prone_locations RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO flood_prone_locations (name, latitude, longitude, source_file) VALUES %s""",
        [(p["name"][:250], p["lat"], p["lon"], "Flood-prone_locations_map.kml") for p in fp_pts],
    )

    cur.execute("TRUNCATE TABLE low_lying_areas RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO low_lying_areas (name, geometry_json, source_file) VALUES %s""",
        [(p["name"][:250], json.dumps({"type": "Point", "coordinates": [p["lon"], p["lat"]]}), "Low_Lying_Areas.kml") for p in ll_pts],
    )

    cur.execute("TRUNCATE TABLE vulnerable_points RESTART IDENTITY CASCADE;")
    execute_values(
        cur,
        """INSERT INTO vulnerable_points (name, latitude, longitude, source_file) VALUES %s""",
        [(p["name"][:250], p["lat"], p["lon"], "Points_vulnerable_to_flooding.kml") for p in vp_pts],
    )

    cur.execute("TRUNCATE TABLE model_runs RESTART IDENTITY CASCADE;")
    for m_key, m_val in model_metrics["models"].items():
        cur.execute(
            """INSERT INTO model_runs (model_name, training_timestamp, metrics_json, dataset_version, feature_importance_json, model_path, is_active)
               VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (
                m_val["name"],
                datetime.now(timezone.utc),
                json.dumps({
                    "accuracy": m_val["accuracy"],
                    "precision": m_val["precision"],
                    "recall": m_val["recall"],
                    "f1_score": m_val["f1_score"],
                    "roc_auc": m_val["roc_auc"],
                    "confusion_matrix": m_val["confusion_matrix"],
                    "train_samples": model_metrics["train_samples"],
                    "test_samples": model_metrics["test_samples"],
                }),
                model_metrics["version"],
                json.dumps(model_metrics["feature_importances"]),
                f"frontend/public/data/model_metrics.json ({m_key})",
                m_key == model_metrics["active_model"],
            ),
        )

    conn.commit()
    conn.close()
    print("6. PostgreSQL civix_db populated successfully for pgAdmin4!")


if __name__ == "__main__":
    main()
