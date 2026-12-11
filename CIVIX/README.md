# Bengaluru Urban Flood Risk & Emergency Routing System (v3.0)

A standalone, city-wide AI & GIS decision-support platform for predicting rainfall-induced road blockages, monitoring live weather telemetry, and computing flood-aware emergency routes across **Bengaluru Urban District** (`12.834°–13.144° N`, `77.460°–77.780° E`).

---

## 1. Current Architecture (Backend-Free Frontend + PostgreSQL for pgAdmin4)

- **Frontend UI (`CIVIX/frontend`, Vite + React + TypeScript + Leaflet Canvas)**:
  - Runs **100% client-side** in the browser with zero Python backend required at runtime.
  - Pre-processed static GIS & ML assets are served from `CIVIX/frontend/public/data/` (`roads.json`, `subsegments.json`, `hospitals.json`, `model_metrics.json`).
  - Live rainfall & 3-hour weather forecasts are fetched directly from **Open-Meteo**.
  - Authority manual road blocks sync instantaneously to the Driver interface via `localStorage` and `BroadcastChannel`.
- **PostgreSQL Database (`civix_db` for pgAdmin4)**:
  - Offline script `CIVIX/scripts/build_citywide_data_and_pg.py` cleans the raw GIS datasets, trains the ML models, exports frontend JSONs, and populates all tables (`segments`, `subsegments`, `roads`, `drainage`, `hospitals`, `flood_prone_locations`, `low_lying_areas`, `vulnerable_points`, `model_runs`) in PostgreSQL for inspection in **pgAdmin4**.

---

## 2. City-Wide Dataset Coverage (Cleaned)

| Dataset | Count | Description |
| :--- | :---: | :--- |
| **Road Network** (`Road_network.geojson`) | **146,424** | Uniform street-level Bengaluru coverage (arterial + residential streets) |
| **Drainage Channels** (`Primary/Secendory/Tertiary_Drains.kml`) | **6,767** | Deduplicated stormwater drains across all 3 tiers |
| **Emergency Facilities** (`Emergency_services.geojson`) | **2,111** | Hospitals, clinics, and fire stations across Bengaluru |
| **Flood Hotspots** (`Flood-prone`, `Low_Lying`, `Vulnerable`) | **398** | 70 flood-prone + 128 low-lying + 200 vulnerable points |
| **Spatial Sub-Zones** | **81** | 9×9 grid covering Bengaluru, each with its own elevation & drainage rainfall threshold |

---

## 3. Road Flood Risk Score Formula

Each road segment $r$ is assigned a rainfall blockage threshold $T_r$ (in mm) calibrated from its local elevation proxy (proximity to low-lying areas, flood-prone hotspots, and vulnerable points), primary/secondary drainage overflow proximity, and road classification factor $F_{\text{type}}$:

$$T_r = \text{clamp}\Big(15.0,\ 85.0,\ 68.0 - 28.0 \cdot S_{\text{topo}} - 16.0 \cdot S_{\text{drain}} - 10.0 \cdot F_{\text{type}}\Big)$$

where:
- $S_{\text{topo}} = \max\!\left(0,\ 1 - \frac{d_{\min(\text{flood\_prone, low\_lying, vulnerable})}}{500\text{ m}}\right)$
- $S_{\text{drain}} = 0.6 \cdot \max\!\left(0,\ 1 - \frac{d_{\text{primary\_drain}}}{90\text{ m}}\right) + 0.4 \cdot \max\!\left(0,\ 1 - \frac{d_{\text{secondary\_drain}}}{140\text{ m}}\right)$

Given current or simulated rainfall $R$ (in mm), the **Road Flood Risk Score** ($0$ to $100$) is calculated as:

- **If manually blocked by Authority**:
  $$\text{Risk Score} = 100$$
- **If rainfall exceeds road threshold ($R > 0.5\text{ mm}$ and $R \ge T_r$)**:
  $$\text{Risk Score} = \min\!\left(100,\ \text{round}\!\left(45 + 35 \cdot \min\!\left(1,\ \frac{R - T_r}{\max(10,\ 0.5 \cdot T_r)}\right) + W_{\text{road}}\right)\right)$$
- **If passable ($R < T_r$)**:
  $$\text{Risk Score} = \max\!\left(0,\ \text{round}\!\left(35 \cdot \frac{R}{\max(1,\ T_r)}\right)\right)$$

where the **Road Importance Weight ($W_{\text{road}}$)** is:
- `motorway` / `trunk` / `primary`: **$+20$**
- `secondary` / `tertiary`: **$+12$**
- `residential` / `service` / other local roads: **$+5$**

Roads with **Risk Score $\ge 65$** are surfaced in the **Quick Action Priority List** (up to 15 highest-priority roads) with recommended field actions.

### Model Confidence
For any rainfall-blocked road, the AI model confidence is computed via logistic margin above threshold:
$$\text{Confidence} = \min\!\left(99.4\%,\ \max\!\left(52.0\%,\ 50 + 49 \cdot \frac{1}{1 + e^{-(R - T_r)/4.5}}\right)\right)$$

---

## 4. Trained AI Model Evaluation (Computed Metrics)

Evaluated on **292,848** held-out test samples (25% stratified split of 1,171,392 road × rainfall samples, no historical rainfall CSVs):

| Model | Accuracy | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: | :---: |
| **XGBoost Classifier (Active)** | **97.56%** | **92.28%** | **98.39%** | **95.23%** |
| **Random Forest Benchmark** | **97.43%** | **91.11%** | **99.31%** | **95.03%** |

---

## 5. Key Features & Portals

- **Login & Registration (`/login`)**:
  - Sign in or register a new **Authority** or **Driver / Customer** account.
  - Role-isolated routing prevents cross-portal access.
  - Demo accounts available via click-to-fill:
    - **Authority**: `admin` / `admin123`
    - **Driver**: `driver1` / `driver123`
- **Authority Portal** (Top Navigation, Pastel UI):
  - **Overview**: Current Bengaluru weather + next 3 hours rainfall forecast, city-wide stats, and real computed AI model metrics.
  - **Live Risk Map**: Road network display with layer toggles, click-to-inspect live rainfall & local threshold, road pop-ups showing **Risk Score**, **Model Confidence**, and **Reason**, manual road blocking, and a **Quick Action Priority List** (shown only when high-risk blocked roads exist).
  - **Scenario Analysis**: Displays all distinct routes between Source and Destination, distance-scaled vehicle animation with `1x` / `2x` / `4x` fast-forward, and live mid-journey rerouting when rainfall increases or roads are manually blocked.
- **Driver Portal**:
  - Displays current Bengaluru weather and blocked roads before starting a journey; once **Start Routing** is clicked, displays only the computed routes with **Distance** and **Time Taken** for each route, plus **Use Current Location (GPS)**.

---

## 6. Quick Start

```powershell
cd CIVIX\frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.
