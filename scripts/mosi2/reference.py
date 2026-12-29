#!/usr/bin/env python3
"""Independent reference for the JavaScript engines, standard library only.

Staging: decision table over (M class, O category, Si) instead of ordered rules.
Scoring: 60-digit Decimal arithmetic, with the spline built from its tail-linear
constraint equations instead of the closed form used in scoring.js.
The model is SYNTHETIC. It is not a MOSI 2.0 equation.

Usage: python3 scripts/mosi2/reference.py > tests/mosi2/fixtures/reference.json
"""
import json
import random
from decimal import Decimal as D, getcontext

getcontext().prec = 60

# rows: Si, columns: M1..M5, each cell lists the stage for O0, O1, O2, O3
TABLE = {
    0: [["I", "I", "II", "II"], ["I", "I", "II", "II"], ["II"] * 4, ["II"] * 4, ["II"] * 4],
    1: [["II", "II", "II", "III"]] * 3 + [["III"] * 4] * 2,
    2: [["III"] * 4] * 5,
    3: [["IV"] * 4] * 5,
}
BMIS = ["30", "30.0001", "34.96", "34.9999999", "35", "35.0001", "39.9999999", "40", "40.0001",
        "44.9999999", "45", "45.0001", "49.96", "49.9999999", "50", "50.0001", "72.4"]


def staging():
    out = []
    for b in BMIS:
        m = min(int((D(b) - 30) // 5), 4)
        for o in range(5):
            for si in range(4):
                out.append({"bmi": float(b), "m": m + 1, "o": o, "si": si, "stage": TABLE[si][m][3 if o == 4 else o]})
    return out


MODEL = {
    "equationId": "EQ02", "architecture": "AMENDED_ALT_A", "scientificVersion": "SYNTHETIC",
    "sourceSha256": "0" * 64, "release": {"publicApproval": True, "parityVerified": True},
    "coefficientScale": "logit", "shrinkage": "none", "intercept": 0.8125,
    "predictors": [
        {"name": "x1", "label": "Synthetic value one", "type": "continuous", "unit": "units", "min": 0, "max": 200,
         "pipeline": [{"op": "winsorize", "lower": 20, "upper": 90}]},
        {"name": "sbp", "label": "Systolic blood pressure", "type": "continuous", "unit": "mmHg", "min": 50, "max": 300,
         "pipeline": [{"op": "winsorize", "lower": 90, "upper": 180}, {"op": "standardize", "center": 130.5, "scale": 15.25}]},
        {"name": "group", "label": "Synthetic group", "type": "categorical", "reference": "a",
         "levels": [{"value": "a", "label": "Group A"}, {"value": "b", "label": "Group B"}]},
    ],
    "terms": [
        {"name": "x1", "coefficient": -0.031, "factors": [{"kind": "linear", "predictor": "x1"}]},
        {"name": "x1 rcs1", "coefficient": 0.047, "factors": [{"kind": "rcs", "predictor": "x1", "knots": [28, 42, 55, 71], "index": 0, "normalized": True}]},
        {"name": "x1 rcs2", "coefficient": -0.112, "factors": [{"kind": "rcs", "predictor": "x1", "knots": [28, 42, 55, 71], "index": 1, "normalized": True}]},
        {"name": "sbp", "coefficient": -0.21, "factors": [{"kind": "linear", "predictor": "sbp"}]},
        {"name": "group b", "coefficient": 0.55, "factors": [{"kind": "level", "predictor": "group", "level": "b"}]},
        {"name": "stage II", "coefficient": -0.3, "factors": [{"kind": "stage", "level": "II"}]},
        {"name": "stage III", "coefficient": -0.6, "factors": [{"kind": "stage", "level": "III"}]},
        {"name": "stage IV", "coefficient": -1.1, "factors": [{"kind": "stage", "level": "IV"}]},
        {"name": "group b x sbp", "coefficient": 0.17, "factors": [{"kind": "level", "predictor": "group", "level": "b"}, {"kind": "linear", "predictor": "sbp"}]},
    ],
}


def dec(x):
    return D(repr(x)) if isinstance(x, float) else D(x)


def spline(x, knots, j):
    """Solve c1, c2 so the quadratic and cubic parts vanish beyond the last knot."""
    t = [D(k) for k in knots]
    a, b = t[-2], t[-1]
    # 1 + c1 + c2 = 0 and t_j + c1*a + c2*b = 0
    c2 = (a - t[j]) / (b - a)
    c1 = -1 - c2
    total = sum(c * (x - k) ** 3 for c, k in ((D(1), t[j]), (c1, a), (c2, b)) if x > k)
    return total / (b - t[0]) ** 2


def score(values, stage):
    x1 = sorted([D(20), dec(values["x1"]), D(90)])[1]
    raw = 126 if values["sbp"] is None else values["sbp"]
    sbp = (sorted([D(90), dec(raw), D(180)])[1] - D("130.5")) / D("15.25")
    b = D(values["group"] == "b")
    knots = [28, 42, 55, 71]
    lp = (D("0.8125") - D("0.031") * x1 + D("0.047") * spline(x1, knots, 0) - D("0.112") * spline(x1, knots, 1)
          - D("0.21") * sbp + D("0.55") * b + D("0.17") * b * sbp
          + {"I": D(0), "II": D("-0.3"), "III": D("-0.6"), "IV": D("-1.1")}[stage])
    return {"values": values, "stage": stage, "linearPredictor": float(lp), "probability": float(1 / (1 + (-lp).exp()))}


def scoring():
    rng = random.Random(20260)
    edge = [5, 20, 28, 42, 55, 71, 90, 140]
    cases = [({"x1": x, "sbp": s, "group": g}) for x in edge for s in (None, 80, 126, 200) for g in "ab"]
    cases += [{"x1": round(rng.uniform(10, 110), 3), "sbp": round(rng.uniform(80, 200), 1), "group": rng.choice("ab")} for _ in range(136)]
    return [score(c, ["I", "II", "III", "IV"][i % 4]) for i, c in enumerate(cases)]


print(json.dumps({"note": "Synthetic software fixtures. Not MOSI 2.0 model output.",
                  "staging": staging(), "model": MODEL, "scoring": scoring()}, indent=1))
