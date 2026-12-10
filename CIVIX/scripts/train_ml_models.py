"""Run ML training pipeline to pre-train XGBoost and Random Forest models for Bengaluru road flood blockage prediction."""

import sys
from pathlib import Path

# Add backend directory to sys.path
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent
backend_dir = project_root / "backend"

if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from app.api.gis import get_road_risk  # type: ignore[import-untyped, import-not-found]
from app.ml.train_pipeline import run_training_pipeline  # type: ignore[import-untyped, import-not-found]


def main():
    print("=" * 72)
    print("Urban Flood Risk and Emergency Accessibility System - ML Model Training")
    print("Study Area: Bengaluru Urban District")
    print("=" * 72)

    print("\n1. Fetching Bengaluru road network with spatial GIS proximity indicators...")
    roads_fc = get_road_risk(rainfall_mm=0.0)
    print(f"Loaded {len(roads_fc.get('features', []))} road segments.")

    print("\n2. Executing training pipeline (Random Forest Benchmark & XGBoost Candidate)...")
    print("   Features: drainage proximity, low-lying areas, flood-prone points, rainfall_mm")
    print("   No historical rainfall CSV data used.")
    results = run_training_pipeline(roads_fc, require_verified_labels=False)

    print("\n3. Training Pipeline Evaluation Metrics:")
    print(f"  • Model Version: {results['version']}")
    print(f"  • Active Model:  {results['active_model']}")
    print(f"  • Total Samples: {results['dataset']['total_samples']}")
    print(f"  • Train Samples: {results['dataset']['train_samples']}")
    print(f"  • Test Samples:  {results['dataset']['test_samples']}")
    print(f"  • Blocked (pos): {results['dataset']['positive_blocked_samples']}")
    print(f"  • Passable (neg): {results['dataset']['negative_passable_samples']}")

    rf_m = results["models"]["random_forest"]["metrics"]
    print(f"\n  ┌────────────────────────────────────────────────────────┐")
    print(f"  │ 1. Random Forest Benchmark Classifier                  │")
    print(f"  ├────────────────────────────────────────────────────────┤")
    print(f"  │  Accuracy:         {rf_m.get('accuracy', 0) * 100:.2f}%                              │")
    print(f"  │  Precision:        {rf_m.get('precision', 0) * 100:.2f}%                              │")
    print(f"  │  Recall:           {rf_m.get('recall', 0) * 100:.2f}%                              │")
    print(f"  │  F1-Score:         {rf_m.get('f1_score', 0) * 100:.2f}%                              │")
    print(f"  │  ROC-AUC:          {rf_m.get('roc_auc', 0):.4f}                                │")
    print(f"  └────────────────────────────────────────────────────────┘")

    xgb_m = results["models"]["xgboost"]["metrics"]
    print(f"\n  ┌────────────────────────────────────────────────────────┐")
    print(f"  │ 2. XGBoost / Gradient Boosting Candidate Classifier    │")
    print(f"  ├────────────────────────────────────────────────────────┤")
    print(f"  │  Accuracy:         {xgb_m.get('accuracy', 0) * 100:.2f}%                              │")
    print(f"  │  Precision:        {xgb_m.get('precision', 0) * 100:.2f}%                              │")
    print(f"  │  Recall:           {xgb_m.get('recall', 0) * 100:.2f}%                              │")
    print(f"  │  F1-Score:         {xgb_m.get('f1_score', 0) * 100:.2f}%                              │")
    print(f"  │  ROC-AUC:          {xgb_m.get('roc_auc', 0):.4f}                                │")
    print(f"  └────────────────────────────────────────────────────────┘")

    print("\n  Top 5 Predictive Features by Gain:")
    for i, f in enumerate(results["feature_importances"][:5], start=1):
        print(f"    {i}. {f['feature']}: {f['importance'] * 100:.2f}%")

    print("\n[SUCCESS] Model artifacts saved to backend/models/")
    print("          Use POST /api/model/train to retrain via API.")


if __name__ == "__main__":
    main()

