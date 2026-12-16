"""Train and evaluate 5 flood-blockage ML models on the full Bengaluru road & drainage dataset."""

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    RandomForestClassifier,
)
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

ROAD_TYPE_MAP = {
    "motorway": 1.0,
    "trunk": 0.9,
    "primary": 0.85,
    "secondary": 0.7,
    "tertiary": 0.55,
    "residential": 0.4,
    "unclassified": 0.35,
    "living_street": 0.3,
    "service": 0.25,
}

FEATURE_NAMES = [
    "rainfall_mm",
    "elevation_index",
    "drainage_capacity_index",
    "hotspot_count",
    "drain_count",
    "road_type_factor",
    "length_m",
]


def main() -> None:
    project_root = Path(__file__).resolve().parent.parent
    data_dir = project_root / "frontend" / "public" / "data"

    print("Loading Bengaluru roads.json and subsegments.json...")
    roads = json.loads((data_dir / "roads.json").read_text(encoding="utf-8"))
    subs = {
        s["id"]: s
        for s in json.loads((data_dir / "subsegments.json").read_text(encoding="utf-8"))
    }

    rain_levels = np.array([0.0, 10.0, 20.0, 30.0, 40.0, 50.0, 65.0, 85.0], dtype=np.float32)
    n_roads = len(roads)
    n_rain = len(rain_levels)
    total_samples = n_roads * n_rain

    X = np.empty((total_samples, len(FEATURE_NAMES)), dtype=np.float32)
    y = np.empty(total_samples, dtype=np.int32)

    row = 0
    for r in roads:
        sub = subs.get(r["s"], {})
        elev = float(sub.get("elevation_index", 0.5))
        drain = float(sub.get("drainage_capacity_index", 0.5))
        hotspots = float(sub.get("hotspot_count", 2))
        drains = float(sub.get("drain_count", 50))
        rt = ROAD_TYPE_MAP.get(r["t"], 0.4)
        length_m = float(r["l"])
        th = float(r["th"])

        for rain in rain_levels:
            X[row, 0] = rain
            X[row, 1] = elev
            X[row, 2] = drain
            X[row, 3] = hotspots
            X[row, 4] = drains
            X[row, 5] = rt
            X[row, 6] = length_m
            y[row] = 1 if (rain > 0.5 and rain >= th) else 0
            row += 1

    print(f"Dataset built: {total_samples:,} samples ({int(y.sum()):,} blocked, {int((1 - y).sum()):,} passable)")
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    models_spec = [
        (
            "xgboost",
            "XGBoost Classifier",
            "Primary real-time flood blockage predictor used on Live Risk Map, Testing Road Blocks, and Driver Routing due to its top accuracy and calibrated probability scores.",
            XGBClassifier(
                n_estimators=90,
                max_depth=6,
                learning_rate=0.12,
                subsample=0.85,
                colsample_bytree=0.85,
                n_jobs=-1,
                random_state=42,
                eval_metric="logloss",
            ),
        ),
        (
            "hist_gradient_boosting",
            "HistGradientBoosting (LightGBM-style)",
            "Fast histogram-binning gradient booster used for rapid city-wide what-if rainfall simulations across 146k+ road segments.",
            HistGradientBoostingClassifier(max_iter=90, max_depth=7, random_state=42),
        ),
        (
            "random_forest",
            "Random Forest Classifier",
            "Parallel bagging ensemble used as a high-recall safety benchmark to ensure critical flooded arterial roads are rarely missed.",
            RandomForestClassifier(n_estimators=40, max_depth=12, n_jobs=-1, random_state=42),
        ),
        (
            "extra_trees",
            "Extra Trees Classifier",
            "Randomized-split tree ensemble used to measure variance reduction and model stability against noisy drainage sensor readings.",
            ExtraTreesClassifier(n_estimators=40, max_depth=12, n_jobs=-1, random_state=42),
        ),
        (
            "logistic_regression",
            "Logistic Regression (Linear Baseline)",
            "Interpretable linear baseline used to verify that non-linear tree ensembles genuinely outperform linear rainfall-threshold separation.",
            make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, random_state=42)),
        ),
    ]

    results_models = {}
    feature_importances = []

    for key, name, purpose, clf in models_spec:
        print(f"Training {name}...")
        clf.fit(X_train, y_train)
        y_pred = clf.predict(X_test)
        y_prob = clf.predict_proba(X_test)[:, 1]
        cm = confusion_matrix(y_test, y_pred).tolist()

        entry = {
            "name": name,
            "use": purpose,
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 4),
            "confusion_matrix": cm,
        }
        results_models[key] = entry
        print(
            f"  -> Accuracy={entry['accuracy']*100:.2f}%, Precision={entry['precision']*100:.2f}%, "
            f"Recall={entry['recall']*100:.2f}%, F1={entry['f1_score']*100:.2f}%"
        )

        if key == "xgboost":
            imps = clf.feature_importances_
            feature_importances = sorted(
                [
                    {"feature": FEATURE_NAMES[i], "importance": round(float(imps[i]), 4)}
                    for i in range(len(FEATURE_NAMES))
                ],
                key=lambda d: d["importance"],
                reverse=True,
            )

    payload = {
        "version": "4.0.0-bengaluru-3d-trained",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_samples": int(total_samples),
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "blocked_samples": int(y.sum()),
        "passable_samples": int((1 - y).sum()),
        "active_model": "xgboost",
        "models": results_models,
        "feature_importances": feature_importances,
    }

    out_path = data_dir / "model_metrics.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Saved real evaluated metrics to {out_path}")


if __name__ == "__main__":
    main()
