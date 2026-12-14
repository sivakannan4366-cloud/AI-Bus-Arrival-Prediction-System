"""Random Forest travel-time estimator trained from the project's bus dataset.

The CSV contains historical travel times but no independent actual-arrival label.
The model therefore estimates that historical-time target from route conditions;
the submitted previous_time is retained as a comparison baseline by the API.
"""
from pathlib import Path

import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

BASE_DIR = Path(__file__).resolve().parent
FEATURES = ["distance_km", "traffic_level", "weather"]
TARGET = "previous_time_min"
data = pd.read_csv(BASE_DIR / "bus_data.csv")
if not set(FEATURES + [TARGET]).issubset(data.columns):
    raise ValueError("bus_data.csv is missing required model columns")
data = data[FEATURES + [TARGET]].apply(pd.to_numeric, errors="coerce").dropna()
if len(data) < 5:
    raise ValueError("At least five complete bus travel-time records are required")
FLEET_RECORD_COUNT = int(pd.read_csv(BASE_DIR / "bus_data.csv")["bus_number"].nunique())

X = data[FEATURES]
y = data[TARGET]
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)
evaluation_model = RandomForestRegressor(n_estimators=200, random_state=42, max_depth=6)
evaluation_model.fit(X_train, y_train)
holdout_predictions = evaluation_model.predict(X_test)
MODEL_METRICS = {
    "samples": int(len(data)),
    "test_samples": int(len(y_test)),
    "mae_minutes": round(float(mean_absolute_error(y_test, holdout_predictions)), 2),
    "rmse_minutes": round(float(mean_squared_error(y_test, holdout_predictions) ** 0.5), 2),
    "r2": round(float(r2_score(y_test, holdout_predictions)), 3),
    "target": TARGET,
    "features": FEATURES,
}

# Refit the deployed model on all existing records after the holdout evaluation.
model = RandomForestRegressor(n_estimators=200, random_state=42, max_depth=6)
model.fit(X, y)


def predict_arrival(distance, traffic, weather, previous_time=None):
    """Estimate travel minutes; prior time remains separate from model features."""
    values = [float(distance), float(traffic), float(weather)]
    if not all(pd.notna(value) for value in values):
        raise ValueError("Prediction values must be finite numbers")
    row = pd.DataFrame([values], columns=FEATURES)
    return round(float(model.predict(row)[0]), 2)


if __name__ == "__main__":
    print("Random Forest holdout evaluation")
    print(MODEL_METRICS)
    for example in [(10, 2, 1, 22), (20, 3, 2, 42)]:
        print(f"{example[0]} km, traffic {example[1]}, weather {example[2]} -> "
              f"{predict_arrival(*example)} min")
