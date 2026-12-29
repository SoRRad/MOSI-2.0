#!/usr/bin/env python3
"""Independent reference for the JavaScript engines, standard library only.

Stage table: decision table over (M class, O category, Si), not ordered rules.
Evidence: every unknown answer is given each definite truth in turn. The plain
  rules are applied to each such world and the outcomes are collected.
Scoring: 60-digit Decimal arithmetic. The spline is integrated piece by piece
  from its second derivative instead of using the closed form.
The model is SYNTHETIC. It is not a MOSI 2.0 equation.

Usage: python3 scripts/mosi2/reference.py > tests/mosi2/fixtures/reference.json
"""
import json
import random
from decimal import Decimal as D, getcontext
from itertools import product

getcontext().prec = 60
SEED = 20260
STAGES = ["I", "II", "III", "IV"]

# rows: Si, columns: M1..M5, each cell lists the stage for O0, O1, O2, O3
TABLE = {
    0: [["I", "I", "II", "II"], ["I", "I", "II", "II"], ["II"] * 4, ["II"] * 4, ["II"] * 4],
    1: [["II", "II", "II", "III"]] * 3 + [["III"] * 4] * 2,
    2: [["III"] * 4] * 5,
    3: [["IV"] * 4] * 5,
}
BMIS = ["30", "30.0001", "34.96", "34.9999999", "35", "35.0001", "39.9999999", "40", "40.0001",
        "44.9999999", "45", "45.0001", "49.96", "49.9999999", "50", "50.0001", "72.4"]


def dec(x):
    return D(repr(x)) if isinstance(x, float) else D(x)


def m_index(bmi):
    return min(int((dec(bmi) - 30) // 5), 4)


def look_up(bmi, o, si):
    return TABLE[si][m_index(bmi)][min(o, 3)]


def stage_table():
    return [{"bmi": float(b), "m": m_index(b) + 1, "o": o, "si": si, "stage": look_up(b, o, si)}
            for b in BMIS for o in range(5) for si in range(4)]


# ---- evidence: possible worlds ----

SOLID = ["kidney", "liver", "heart", "lung", "pancreas", "intestine", "multiple_nonkidney", "unspecified"]
YES_NO = {"present": [True], "not_established": [False], "unknown": [True, False]}
DISEASES = ["ckd", "cirrhosis", "cardiac", "stroke"]


def dialysis_truths(c):
    """never: no maintenance dialysis. current: failure now. past: history without shown recovery."""
    kind = c.get("dialysis", "not_established")
    if kind == "unknown":
        return ["never", "past", "current"]
    if kind != "maintenance":
        return ["never"]
    if c["dialysisRecency"] == "within":
        return ["current"]
    if c["recovery"] == "met":
        return ["recovered"]
    kidney_works = c["transplant"] == "kidney" and c["graft"] == "functioning"
    if c["dialysisRecency"] == "beyond" and kidney_works:
        return ["recovered"]
    return ["past", "current"]


def graft_truths(c):
    """The graft's organ matters only as kidney or other, and its state as works or failed."""
    organ, state = c.get("transplant", "none"), c.get("graft")
    if organ in ("none", "tissue"):
        return ["no graft"]
    if organ == "unknown":
        return ["no graft", "kidney works", "other works", "failed"]
    organs = {"kidney": ["kidney"], "unspecified": ["kidney", "other"]}.get(organ, ["other"])
    works = [o + " works" for o in organs]
    if state == "functioning":
        return works
    if state == "failed" and organ != "unspecified":
        return ["failed"]
    return works + ["failed"]


def injury(w):
    """Si tier of one fully known world."""
    if w["dialysis"] == "current" or w["graft"] == "failed" or w["egfr"] == "failure":
        return 3
    if (any(w[d] for d in DISEASES) or w["fib4"] or w["egfr"] == "reduced"
            or w["dialysis"] == "past" or w["graft"] == "kidney works"):
        return 2
    if w["sugar"] == "t2d" and (w["micro"] or w["uacr"]):
        return 1
    return 0


def worlds(c):
    if c["organReview"] == "unknown":
        # Every diagnosis question is open. Entered laboratory criteria still count.
        c = {**c, **{k: "unknown" for k in DISEASES + ["microvascular", "dialysis", "transplant"]}}
    truths = {
        "htn": YES_NO[c["htn"]], "lipids": YES_NO[c["lipids"]], "osa": YES_NO[c["osa"]],
        "sugar": {"t2d": ["t2d"], "prediabetes": ["other"], "lab": ["other"], "not_established": ["none"], "t1d": ["none"], "other": ["other", "none"],
                  "unknown": ["t2d", "other", "none"]}[c["glycemia"]],
        "micro": YES_NO[c.get("microvascular", "not_established")],
        "uacr": [c.get("uacr") == "persistent"],
        "egfr": {None: ["fine"], "not_met": ["fine"], "below60": ["reduced"], "below15": ["failure"],
                 "conflicting": ["fine", "reduced", "failure"]}[c.get("egfr")],
        "fib4": ["fib4" in c and dec(c["fib4"]) > D("2.67")],
        "dialysis": dialysis_truths(c), "graft": graft_truths(c),
    }
    for d in DISEASES:
        truths[d] = YES_NO[c.get(d, "not_established")]
    for combination in product(*truths.values()):
        yield dict(zip(truths, combination))


def judge(c):
    if c["adult"] == "no" or dec(c["bmi"]) < 30:
        return {"status": "out_of_scope", "stages": []}
    if c["adult"] == "unknown":
        return {"status": "scope_unresolved", "stages": []}
    seen = set()
    for w in worlds(c):
        o = sum([w["htn"], w["lipids"], w["osa"], w["sugar"] != "none"])
        si = injury(w)
        seen.add((look_up(c["bmi"], o, si), o, si))
    stages = sorted({s for s, _, _ in seen}, key=STAGES.index)
    counts = [o for _, o, _ in seen]
    return {"status": "exact" if len(stages) == 1 else "possible", "stages": stages,
            "si": sorted({si for _, _, si in seen}), "o": [min(counts), max(counts)]}


# ---- evidence: inputs ----

GLYCEMIA = ["t2d", "prediabetes", "lab", "not_established", "unknown", "other"]
KNOWN = ["present", "not_established", "unknown"]
RECOVERY = ["met", "not_met", "unknown"]
GRAFT = ["functioning", "failed", "unknown"]
DIALYSIS = ([{"dialysis": d} for d in ("not_established", "nonqualifying", "unknown")]
            + [{"dialysis": "maintenance", "dialysisRecency": "within", **x} for x in ({}, {"dialysisDays": 0}, {"dialysisDays": 45})]
            + [{"dialysis": "maintenance", "dialysisRecency": "beyond", "recovery": r, **x}
               for r in RECOVERY for x in ({}, {"dialysisDays": 61}, {"dialysisDays": 90}, {"dialysisDays": 91})]
            + [{"dialysis": "maintenance", "dialysisRecency": "beyond", "dialysisDays": n, "recovery": r}
               for n in (46, 60) for r in RECOVERY[1:]]
            + [{"dialysis": "maintenance", "dialysisRecency": "unknown", "recovery": r} for r in RECOVERY])
TRANSPLANT = ([{"transplant": t} for t in ("none", "tissue", "unknown")]
              + [{"transplant": t, "graft": g} for t in SOLID for g in GRAFT])
LABS = [{}] + [{"egfr": e} for e in ("below15", "below60", "not_met", "conflicting")] \
    + [{"uacr": u} for u in ("persistent", "not_met")] + [{"fib4": f} for f in (0.9, 2.67, 2.6700001, 3.4)]
ORDER = ["adult", "bmi", "htn", "lipids", "osa", "glycemia", "organReview", "ckd", "microvascular", "cirrhosis", "cardiac",
         "stroke", "dialysis", "dialysisRecency", "dialysisDays", "recovery", "transplant", "graft", "egfr", "uacr", "fib4"]


def case(bmi=36, o=1, glycemia="not_established", review="enter", adult="yes", **answers):
    """Valid input with only the questions this combination would show. o sets hypertension, lipids and OSA."""
    c = {"adult": adult, "bmi": bmi, "glycemia": glycemia, "organReview": review}
    for i, k in enumerate(("htn", "lipids", "osa")):
        c[k] = "present" if i < o else "not_established"
    if review == "enter":
        c.update({k: "not_established" for k in DISEASES + ["dialysis"]}, transplant="none")
        if glycemia in ("t2d", "unknown"):
            c["microvascular"] = "not_established"
    c.update(answers)
    return {k: c[k] for k in ORDER if k in c}


def valid(c):
    return not (c.get("recovery") == "met" and c.get("egfr") == "below15")


def systematic():
    out = [case(bmi=b, adult=a) for a, b in (("no", 36), ("no", 52.5), ("unknown", 36), ("unknown", 45), ("yes", 29.9999999), ("yes", 18.5))]
    # diabetes gate, microvascular complications and UACR
    for g, o, b in product(GLYCEMIA, range(4), (36, 45)):
        for m in KNOWN if g in ("t2d", "unknown") else [None]:
            for lab in LABS[0], LABS[5], LABS[6]:
                out.append(case(b, o, g, **lab, **({"microvascular": m} if m else {})))
    # closed and open organ review with each laboratory route
    out += [case(39.9999999, i % 3, g, r, **lab)
            for i, (r, g, lab) in enumerate(product(("none", "unknown"), GLYCEMIA, LABS))]
    # every dialysis answer with every transplant answer
    out += [case(37, i % 2, **d, **t) for i, (d, t) in enumerate(product(DIALYSIS, TRANSPLANT)) if len(d) < 4 or t.get("transplant") in ("none", "kidney")]
    # every dialysis answer with every eGFR answer, without and with a functioning kidney graft
    out += [case(33, 0, **d, **lab, **t) for d in DIALYSIS if "dialysisDays" not in d for lab in LABS[1:5] for t in (TRANSPLANT[0], TRANSPLANT[3])]
    # single organ routes at each class boundary
    out += [case(b, 2, **{k: a}) for k in DISEASES for a in KNOWN for b in (34.9999999, 35, 40, 44.9999999, 50)]
    # open metabolic conditions
    out += [case((36, 41, 46)[i % 3], htn=h, lipids=l, osa=s, glycemia=g, **({"uacr": "persistent"} if i % 2 else {}))
            for i, (h, l, s, g) in enumerate(product(KNOWN, KNOWN, KNOWN, GLYCEMIA))]
    return out


def pick(rng, options, quiet=0.0):
    """Uses only random(), so output is the same on every Python version. quiet favours the first option."""
    return options[0] if rng.random() < quiet else options[int(rng.random() * len(options))]


def random_case(rng):
    calm = pick(rng, [0.0, 0.6, 0.9])
    negative = ["not_established", "present", "unknown"]
    a = {k: pick(rng, negative, calm / 2) for k in ("htn", "lipids", "osa")}
    g, review = pick(rng, GLYCEMIA), pick(rng, ["enter", "none", "unknown"], 0.7)
    if review == "enter":
        a.update({k: pick(rng, negative, calm) for k in DISEASES})
        if g in ("t2d", "unknown"):
            a["microvascular"] = pick(rng, negative, calm / 2)
        a.update(pick(rng, DIALYSIS, calm))
        a.update(pick(rng, TRANSPLANT, calm))
    for lab in (LABS[:5], [{}] + LABS[5:7], [{}] + LABS[7:]):
        a.update(pick(rng, lab, calm))
    bmi = pick(rng, [float(b) for b in BMIS]) if rng.random() < 0.3 else round(30 + 28 * rng.random(), 2)
    return case(bmi, glycemia=g, review=review, **a)


def type_one():
    """Added for 0.2.1: type 1 diabetes alone is excluded from the metabolic condition and from both type 2 gates.
    Kept apart so that the earlier cases stay exactly as they were."""
    return [{"input": c, **judge(c)} for c in (case(b, o, "t1d", r, **lab)
            for b, o, r, lab in product((36, 45), range(4), ("enter", "none", "unknown"), LABS))]


def evidence(total=1500):
    rng, out, seen = random.Random(SEED), [], set()
    pool = systematic()
    while len(out) < total:
        c = pool.pop(0) if pool else random_case(rng)
        key = json.dumps(c, sort_keys=True)
        if valid(c) and key not in seen:
            seen.add(key)
            out.append({"input": c, **judge(c)})
    assert not pool, "systematic cases were cut short"
    return out


# ---- synthetic model ----

KNOTS = [28, 42, 71]
SPLINE = {"kind": "rcs", "predictor": "x1", "knots": KNOTS, "index": 0, "normalized": True}
SBP, GROUP_B = {"kind": "linear", "predictor": "sbp"}, {"kind": "level", "predictor": "group", "level": "b"}
MODEL = {
    "equationId": "EQ02", "architecture": "AMENDED_ALT_A", "scientificVersion": "SYNTHETIC, not MOSI",
    "sourceSha256": "0" * 64,
    "release": {"approvalRecord": "SYNTHETIC, never approved for use", "approvedOn": "2000-01-01", "parityFixture": "SYNTHETIC reference.json"},
    "coefficientScale": "logit", "shrinkage": "none", "intercept": 0.8125,
    "eligibility": [{"field": "adult", "allowed": ["yes"], "text": "Synthetic rule: adults only."}],
    "predictors": [
        {"name": "x1", "label": "Synthetic value one", "type": "continuous", "unit": "units", "min": 0, "max": 200,
         "pipeline": [{"op": "winsorize", "lower": 20, "upper": 90}]},
        {"name": "sbp", "label": "Systolic blood pressure", "type": "continuous", "unit": "mmHg", "min": 50, "max": 300,
         "pipeline": [{"op": "winsorize", "lower": 90, "upper": 180}, {"op": "standardize", "center": 130.5, "scale": 15.25}]},
        {"name": "bmi", "label": "Body mass index", "type": "continuous", "unit": "kg/m2", "min": 10, "max": 150, "derivedFrom": "bmi",
         "pipeline": [{"op": "winsorize", "lower": 31.5, "upper": 58}, {"op": "standardize", "center": 42.5, "scale": 6.25}]},
        {"name": "group", "label": "Synthetic group", "type": "categorical", "reference": "a",
         "levels": [{"value": "a", "label": "Group A"}, {"value": "b", "label": "Group B"}]},
    ],
    "terms": [
        {"name": "x1", "coefficient": -0.031, "factors": [{"kind": "linear", "predictor": "x1"}]},
        {"name": "x1 spline", "coefficient": 0.047, "factors": [SPLINE]},
        {"name": "sbp", "coefficient": -0.21, "factors": [SBP]},
        {"name": "bmi", "coefficient": 0.18, "factors": [{"kind": "linear", "predictor": "bmi"}]},
        {"name": "group b", "coefficient": 0.55, "factors": [GROUP_B]},
        {"name": "group b x sbp", "coefficient": 0.17, "factors": [GROUP_B, SBP]},
        {"name": "stage II", "coefficient": -0.3, "factors": [{"kind": "stage", "level": "II"}]},
        {"name": "stage III", "coefficient": -0.6, "factors": [{"kind": "stage", "level": "III"}]},
        {"name": "stage IV", "coefficient": -1.1, "factors": [{"kind": "stage", "level": "IV"}]},
        {"name": "stage_lin x sbp", "coefficient": 0.093, "factors": [{"kind": "stage_lin"}, SBP]},
        {"name": "stage_lin x group b", "coefficient": -0.127, "factors": [{"kind": "stage_lin"}, GROUP_B]},
    ],
}


def spline(x, knots):
    """Three knots: the second derivative is a tent, 0 at the outer knots and 6(t2 - t1) at the middle one.
    Integrate it twice from the first knot, where value and slope are 0. Beyond the last knot it is a line."""
    t1, t2, t3 = (D(k) for k in knots)
    peak = 6 * (t2 - t1)
    value = slope = D(0)
    for start, end, left, right in ((t1, t2, D(0), peak), (t2, t3, peak, D(0)), (t3, None, D(0), D(0))):
        if x <= start:
            break
        h = (x if end is None else min(x, end)) - start
        climb = D(0) if end is None else (right - left) / (end - start)
        value += slope * h + left * h ** 2 / 2 + climb * h ** 3 / 6
        slope += left * h + climb * h ** 2 / 2
    return value / (t3 - t1) ** 2


def hold(x, low, high):
    return sorted([D(low), x, D(high)])[1]


def score(c, values):
    stage = judge(c)["stages"][0]
    x1 = hold(dec(values["x1"]), "20", "90")
    sbp = (hold(dec(values.get("sbp", 126)), "90", "180") - D("130.5")) / D("15.25")
    bmi = (hold(dec(c["bmi"]), "31.5", "58") - D("42.5")) / D("6.25")
    b, lin = D(values["group"] == "b"), D(STAGES.index(stage))
    lp = (D("0.8125") - D("0.031") * x1 + D("0.047") * spline(x1, KNOTS) - D("0.21") * sbp + D("0.18") * bmi
          + D("0.55") * b + D("0.17") * b * sbp + D("0.093") * lin * sbp - D("0.127") * lin * b
          + {"I": D(0), "II": D("-0.3"), "III": D("-0.6"), "IV": D("-1.1")}[stage])
    return {"input": c, "values": values, "stage": stage, "linearPredictor": float(lp), "probability": float(1 / (1 + (-lp).exp()))}


def scoring(total=200):
    rng, out = random.Random(SEED + 1), []
    # one way to reach each stage; I needs BMI below 40 and II here needs two conditions
    routes = [lambda b: case(b if b < 40 else 38.25, 1, review="none"), lambda b: case(b, 2, review="none"),
              lambda b: case(b, 1, ckd="present"), lambda b: case(b, 0, dialysis="maintenance", dialysisRecency="within")]
    bmis = [30, 31.5, 34.9999999, 35, 39.9999999, 40, 45, 50, 58, 64.2]
    edges = list(product([5, 20, 28, 42, 71, 90, 140], [None, 80, 90, 126, 180, 200], "ab"))
    for i in range(total):
        if i < len(edges):
            x1, sbp, group = edges[i]
            bmi = bmis[i % len(bmis)]
        else:
            x1, sbp, group = round(10 + 100 * rng.random(), 3), round(80 + 120 * rng.random(), 1), pick(rng, "ab")
            bmi = round(30 + 32 * rng.random(), 3)
        # the blank SBP is left out; the 126 mmHg fallback must be applied
        values = {"x1": x1, **({} if sbp is None else {"sbp": sbp}), "group": group}
        out.append(score(routes[(i + i // 4) % 4](bmi), values))
    return out


def lines(rows):
    return "[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]"


print("{\n" + ",\n".join([
    '"note": "Synthetic software fixtures. Not patient data and not MOSI 2.0 model output."',
    '"staging": ' + lines(stage_table()),
    '"evidence": ' + lines(evidence() + type_one()),
    '"model": ' + json.dumps(MODEL, indent=1),
    '"scoring": ' + lines(scoring()),
]) + "\n}")
