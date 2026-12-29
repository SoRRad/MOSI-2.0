import assert from "node:assert/strict";
import test from "node:test";
import { EQUATIONS } from "../../../mosi2/assets/js/domain/registry.js";
import { assignStage, mClass, stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { bmiFromMetric, bmiFromUs, parseDecimal } from "../../../mosi2/assets/js/domain/units.js";

// BMI 36 with one metabolic condition and no organ evidence: Stage I until something is added.
const base = {
  adult: "yes", bmi: 36, htn: "present", lipids: "not_established", osa: "not_established", glycemia: "not_established",
  organReview: "enter", ckd: "not_established", cirrhosis: "not_established", cardiac: "not_established", stroke: "not_established",
  dialysis: "not_established", transplant: "none",
};
const run = (over = {}) => stageCase({ ...base, ...over });
const stages = (over, expected) => {
  const r = run(over);
  assert.deepEqual(r.stages, expected, JSON.stringify(over));
  assert.equal(r.status, expected.length === 1 ? "exact" : "possible", JSON.stringify(over));
};
const tiers = (over, expected) => assert.deepEqual(run(over).si.tiers, expected, JSON.stringify(over));
const route = (r, id) => {
  const found = r.trace.filter((t) => t.route === id);
  assert.equal(found.length, 1, `one trace entry for ${id}`);
  return found[0];
};
const noStage = (r) => assert.equal((r.stages ?? []).length, 0);

const t2d = (over = {}) => ({ glycemia: "t2d", htn: "not_established", microvascular: "not_established", ...over });
const active = { dialysis: "maintenance", dialysisRecency: "within" };
const past = (over = {}) => ({ dialysis: "maintenance", dialysisRecency: "beyond", recovery: "not_met", ...over });
const graft = (transplant, state) => ({ transplant, graft: state });
const NON_KIDNEY = ["liver", "heart", "lung", "pancreas", "intestine", "multiple_nonkidney"];

test("case 1: BMI classes change exactly at 30, 35, 40, 45 and 50, without rounding", () => {
  const classes = [[30, 1], [34.9999999, 1], [35, 2], [39.9999999, 2], [40, 3], [44.9999999, 3], [45, 4], [49.9999999, 4], [50, 5], [80, 5]];
  for (const [bmi, m] of classes) {
    assert.equal(mClass(bmi), m, `BMI ${bmi}`);
    assert.equal(run({ bmi }).m, m, `BMI ${bmi}`);
  }
  assert.equal(run({ bmi: 29.9999999 }).status, "out_of_scope");
  stages({ bmi: 39.9999999 }, ["I"]);
  stages({ bmi: 40 }, ["II"]);
  assert.equal(run({ bmi: 39.9999999 }).bmi, 39.9999999);
});

test("scope: BMI below 30 and age below 18 get no stage, and unknown adult status is unresolved", () => {
  const low = run({ bmi: 29.9999999 });
  assert.deepEqual([low.status, low.code], ["out_of_scope", "BMI_BELOW_30"]);
  const child = run({ adult: "no" });
  assert.deepEqual([child.status, child.code], ["out_of_scope", "NOT_ADULT"]);
  const open = run({ adult: "unknown" });
  assert.deepEqual([open.status, open.code], ["scope_unresolved", "ADULT_UNKNOWN"]);
  [low, child, open].forEach(noStage);
  assert.equal(run().architecture, "AMENDED_ALT_A");
});

test("case 2: four conditions count once each, and any dysglycemia answer adds one point", () => {
  const none = { htn: "not_established" };
  assert.deepEqual(run(none).o, { min: 0, max: 0 });
  assert.deepEqual(run().o, { min: 1, max: 1 });
  assert.deepEqual(run({ lipids: "present" }).o, { min: 2, max: 2 });
  assert.deepEqual(run({ lipids: "present", osa: "present" }).o, { min: 3, max: 3 });
  assert.deepEqual(run({ lipids: "present", osa: "present", glycemia: "prediabetes" }).o, { min: 4, max: 4 });
  for (const glycemia of ["t2d", "prediabetes", "lab"]) assert.deepEqual(run({ ...none, glycemia }).o, { min: 1, max: 1 }, glycemia);
  assert.deepEqual(run({ ...none, glycemia: "unknown" }).o, { min: 0, max: 1 });
  assert.deepEqual(run({ lipids: "unknown", osa: "unknown" }).o, { min: 1, max: 3 });
});

test("case 2: three and four conditions give the same stage", () => {
  for (const [bmi, si, stage] of [[36, 0, "II"], [36, 1, "III"], [42, 1, "III"], [36, 2, "III"], [36, 3, "IV"]]) {
    assert.equal(assignStage(bmi, 3, si), stage);
    assert.equal(assignStage(bmi, 4, si), stage);
  }
});

test("case 3: each precedence branch", () => {
  assert.equal(assignStage(30, 0, 3), "IV");
  assert.equal(assignStage(30, 0, 2), "III");
  assert.equal(assignStage(44.9999999, 2, 1), "II");
  assert.equal(assignStage(45, 0, 1), "III");
  assert.equal(assignStage(30, 3, 1), "III");
  assert.equal(assignStage(39.9999999, 1, 0), "I");
  assert.equal(assignStage(39.9999999, 2, 0), "II");
  assert.equal(assignStage(40, 0, 0), "II");
  assert.equal(assignStage(60, 4, 0), "II");
});

test("case 3: Si1 evidence escalates at BMI 45 or at three conditions", () => {
  const si1 = t2d({ microvascular: "present" });
  stages({ ...si1, bmi: 30 }, ["II"]);
  stages({ ...si1, bmi: 44.9999999 }, ["II"]);
  stages({ ...si1, bmi: 45 }, ["III"]);
  stages({ ...si1, htn: "present" }, ["II"]);
  stages({ ...si1, htn: "present", osa: "present" }, ["III"]);
});

test("case 4: diabetic nephropathy, retinopathy or neuropathy with T2D is Si1 without a UACR", () => {
  const r = run(t2d({ microvascular: "present" }));
  assert.deepEqual([r.si.tiers, r.stages], [[1], ["II"]]);
  assert.equal(route(r, "microvascular").state, "met");
  assert.equal(route(r, "uacr").state, "not_measured");
  stages(t2d({ microvascular: "present", ckd: "present" }), ["III"]);
  tiers(t2d({ microvascular: "unknown" }), [0, 1]);
});

test("case 5: persistent UACR is Si1 only with confirmed T2D", () => {
  tiers(t2d({ uacr: "persistent" }), [1]);
  stages(t2d({ uacr: "persistent" }), ["II"]);
  for (const glycemia of ["prediabetes", "lab", "not_established"]) {
    const r = run({ glycemia, htn: "not_established", uacr: "persistent" });
    assert.deepEqual([r.si.tiers, r.stages], [[0], ["I"]], glycemia);
    assert.notEqual(route(r, "uacr").state, "met", glycemia);
  }
  tiers({ glycemia: "unknown", microvascular: "not_established", uacr: "persistent" }, [0, 1]);
  tiers({ glycemia: "unknown", microvascular: "present" }, [0, 1]);
});

test("open diabetes status is followed through as a whole, not split into parts", () => {
  // T2D gives two conditions and Si1; prediabetes gives two and Si0; none gives one and Si0.
  stages({ glycemia: "unknown", microvascular: "present" }, ["I", "II"]);
  // T2D gives three conditions and Si1 (III); otherwise II.
  stages({ glycemia: "unknown", microvascular: "present", lipids: "present" }, ["II", "III"]);
  stages({ glycemia: "unknown", microvascular: "present", bmi: 45 }, ["II", "III"]);
});

test("case 6: an unmeasured UACR adds nothing but stays listed as not measured", () => {
  for (const over of [{}, t2d()]) {
    const r = run(over);
    assert.deepEqual([r.status, r.stages, r.si.tiers], ["exact", ["I"], [0]]);
  }
  assert.equal(route(run(t2d()), "uacr").state, "not_measured");
  assert.deepEqual(route(run(t2d()), "uacr").tiers, [0]);
  assert.equal(route(run(t2d({ uacr: "not_met" })), "uacr").state, "not_established");
});

test("case 7: documented CKD or persistent eGFR below 60 is Si2 without a UACR", () => {
  for (const over of [{ ckd: "present" }, { egfr: "below60" }, { organReview: "none", egfr: "below60" }]) {
    const r = run(over);
    assert.deepEqual([r.si.tiers, r.stages], [[2], ["III"]], JSON.stringify(over));
  }
  assert.equal(route(run({ ckd: "present" }), "egfr").state, "not_measured");
  stages({ egfr: "not_met" }, ["I"]);
});

test("cirrhosis, heart disease and stroke are Si2 routes, and unknown leaves Si0 or Si2", () => {
  for (const id of ["ckd", "cirrhosis", "cardiac", "stroke"]) {
    stages({ [id]: "present" }, ["III"]);
    stages({ [id]: "unknown" }, ["I", "III"]);
    tiers({ [id]: "unknown" }, [0, 2]);
    assert.equal(route(run({ [id]: "present" }), id).state, "met");
    assert.equal(route(run({ [id]: "unknown" }), id).state, "unresolved");
    assert.equal(route(run(), id).state, "not_established");
  }
});

test("case 8: FIB-4 of exactly 2.67 does not qualify, above it does, and a missing value adds nothing", () => {
  stages({ fib4: 2.67 }, ["I"]);
  stages({ fib4: 2.6700001 }, ["III"]);
  stages({ fib4: 2.7 }, ["III"]);
  stages({}, ["I"]);
  assert.equal(route(run({ fib4: 2.67 }), "fib4").state, "not_established");
  assert.equal(route(run({ fib4: 2.6700001 }), "fib4").state, "met");
  assert.equal(route(run(), "fib4").state, "not_measured");
});

test("case 9: persistent eGFR below 15 is Si3, an unmet criterion is not, and conflict stays open", () => {
  stages({ egfr: "below15" }, ["IV"]);
  stages({ egfr: "not_met" }, ["I"]);
  tiers({ egfr: "conflicting" }, [0, 2, 3]);
  stages({ egfr: "conflicting" }, ["I", "III", "IV"]);
  assert.equal(route(run({ egfr: "conflicting" }), "egfr").state, "unresolved");
  assert.equal(route(run({ egfr: "below15" }), "egfr").state, "met");
  stages({ egfr: "conflicting", ckd: "present" }, ["III", "IV"]);
});

test("case 10: current maintenance dialysis is Stage IV on any day up to 45, however new", () => {
  stages(active, ["IV"]);
  for (const dialysisDays of [0, 1, 45]) stages({ ...active, dialysisDays }, ["IV"]);
  assert.equal(route(run(active), "dialysis").state, "met");
  assert.deepEqual(route(run(active), "dialysis").tiers, [3]);
});

test("case 10: acute-only treatment, G0491 alone, access or planning does not establish maintenance dialysis", () => {
  stages({ dialysis: "nonqualifying" }, ["I"]);
  assert.equal(route(run({ dialysis: "nonqualifying" }), "dialysis").state, "not_established");
  tiers({ dialysis: "unknown" }, [0, 2, 3]);
  stages({ dialysis: "unknown" }, ["I", "III", "IV"]);
});

test("case 11: more than 45 days since dialysis is Stage III or IV until recovery is shown", () => {
  for (const dialysisDays of [undefined, 46, 60, 61, 90, 91]) {
    for (const recovery of ["not_met", "unknown"]) {
      stages(past({ dialysisDays, recovery }), ["III", "IV"]);
      tiers(past({ dialysisDays, recovery }), [2, 3]);
    }
  }
  stages(past({ dialysisRecency: "unknown" }), ["III", "IV"]);
  assert.equal(route(run(past()), "dialysis").state, "unresolved");
});

test("case 11: established recovery ends the dialysis route", () => {
  for (const dialysisDays of [undefined, 61, 90, 91]) stages(past({ dialysisDays, recovery: "met" }), ["I"]);
  stages(past({ dialysisRecency: "unknown", recovery: "met" }), ["I"]);
  stages(past({ recovery: "met", ckd: "present" }), ["III"]);
});

test("case 12: kidney graft function decides Stage III, IV or the range between them", () => {
  stages(graft("kidney", "functioning"), ["III"]);
  stages({ ...graft("kidney", "functioning"), egfr: "below60" }, ["III"]);
  stages(graft("kidney", "failed"), ["IV"]);
  stages({ ...graft("kidney", "functioning"), egfr: "below15" }, ["IV"]);
  stages({ ...graft("kidney", "functioning"), ...active }, ["IV"]);
  stages(graft("kidney", "unknown"), ["III", "IV"]);
  tiers(graft("kidney", "unknown"), [2, 3]);
  stages({ ...graft("kidney", "unknown"), ...active }, ["IV"]);
});

test("a functioning kidney graft settles past dialysis, but not dialysis with unknown timing", () => {
  stages({ ...graft("kidney", "functioning"), ...past() }, ["III"]);
  stages({ ...graft("kidney", "functioning"), ...past({ dialysisRecency: "unknown" }) }, ["III", "IV"]);
  stages({ ...graft("kidney", "unknown"), ...past() }, ["III", "IV"]);
  stages({ ...graft("liver", "functioning"), ...past() }, ["III", "IV"]);
});

test("case 13: a functioning non-kidney graft sets no floor, and its failure is Stage IV", () => {
  for (const organ of NON_KIDNEY) {
    stages({ ...graft(organ, "functioning"), bmi: 37 }, ["I"]);
    stages({ ...graft(organ, "failed"), bmi: 37 }, ["IV"]);
    stages({ ...graft(organ, "unknown"), bmi: 37 }, ["I", "IV"]);
    tiers(graft(organ, "unknown"), [0, 3]);
  }
});

test("case 14: an unspecified organ or unknown history stays unspecified, and tissue adds nothing", () => {
  tiers(graft("unspecified", "functioning"), [0, 2]);
  stages(graft("unspecified", "functioning"), ["I", "III"]);
  for (const state of ["failed", "unknown"]) stages(graft("unspecified", state), ["I", "III", "IV"]);
  tiers({ transplant: "unknown" }, [0, 2, 3]);
  stages({ transplant: "tissue" }, ["I"]);
  stages({ transplant: "none" }, ["I"]);
});

test("case 15: an unmeasured lab and unresolved graft function are recorded differently", () => {
  const lab = run(t2d());
  for (const id of ["uacr", "egfr", "fib4"]) {
    assert.equal(route(lab, id).state, "not_measured", id);
    assert.deepEqual(route(lab, id).tiers, [0], id);
  }
  assert.deepEqual([lab.status, lab.stages], ["exact", ["I"]]);
  const open = run(graft("liver", "unknown"));
  assert.equal(route(open, "transplant").state, "unresolved");
  assert.deepEqual(route(open, "transplant").tiers, [0, 3]);
  assert.deepEqual([open.status, open.stages], ["possible", ["I", "IV"]]);
});

test("case 16: treatment choice is not staging evidence", () => {
  const before = run({ ckd: "present" });
  for (const modality of ["surgery", "medication"]) assert.deepEqual(run({ ckd: "present", modality }), before);
});

test("organ review: none closes every diagnosis route and unknown opens them", () => {
  const closed = { ...base, organReview: "none" };
  for (const id of ["ckd", "cirrhosis", "cardiac", "stroke", "dialysis", "transplant"]) delete closed[id];
  const none = stageCase(closed);
  assert.deepEqual([none.status, none.stages, none.si.tiers], ["exact", ["I"], [0]]);
  for (const id of ["ckd", "cirrhosis", "cardiac", "stroke", "dialysis", "transplant"]) assert.equal(route(none, id).state, "not_established", id);

  const open = stageCase({ ...closed, organReview: "unknown" });
  assert.deepEqual([open.stages, open.si.tiers], [["I", "III", "IV"], [0, 2, 3]]);
  for (const id of ["ckd", "cirrhosis", "cardiac", "stroke", "dialysis", "transplant"]) assert.equal(route(open, id).state, "unresolved", id);
  const withT2d = stageCase({ ...closed, organReview: "unknown", glycemia: "t2d" });
  assert.deepEqual([withT2d.stages, withT2d.si.tiers], [["II", "III", "IV"], [0, 1, 2, 3]]);
  assert.deepEqual(stageCase({ ...closed, organReview: "unknown", egfr: "below15" }).stages, ["IV"]);
});

test("a confirmed higher route settles the stage and keeps lower gaps in the trace", () => {
  const r = run({ ...active, ckd: "unknown", transplant: "unknown", lipids: "unknown" });
  assert.deepEqual([r.status, r.stages, r.si.tiers], ["exact", ["IV"], [3]]);
  for (const id of ["ckd", "transplant", "lipids"]) assert.equal(route(r, id).state, "unresolved", id);
  stages({ bmi: 42, lipids: "unknown" }, ["II"]);
  stages({ lipids: "unknown" }, ["I", "II"]);
});

test("every route appears in the trace, and conditions carry no Si tier", () => {
  const r = run(t2d());
  const ids = ["htn", "lipids", "osa", "glycemia", "microvascular", "uacr", "ckd", "egfr", "dialysis", "cirrhosis", "fib4", "cardiac", "stroke", "transplant"];
  for (const id of ids) {
    const entry = route(r, id);
    assert.ok(["met", "not_established", "not_measured", "unresolved", "not_applicable"].includes(entry.state), id);
    assert.ok(entry.text, id);
  }
  for (const id of ids.slice(0, 4)) assert.equal(route(r, id).tiers, null, id);
  assert.equal(r.trace.length, ids.length);
});

test("unit conversion and number reading", () => {
  assert.equal(bmiFromMetric(89.6, 160), 35);
  assert.ok(Math.abs(bmiFromUs(220.462262184878, 5, 10.8661417322835) - bmiFromMetric(100, 180)) < 1e-9);
  assert.equal(parseDecimal(""), null);
  for (const bad of ["42,5", "1e3", "-4", "abc", "."]) assert.ok(Number.isNaN(parseDecimal(bad)), bad);
});

test("the registry holds the 17 equations with their outcomes, horizons and tiers", () => {
  const row = (e) => `${e.id} ${e.modality} ${e.endpoint.kind} ${e.endpoint.months} ${e.tier}`;
  assert.deepEqual(EQUATIONS.map(row), [
    "EQ01 surgery TWL 12 Tier 2", "EQ02 surgery TWL 12 Tier 1", "EQ03 surgery TWL 24 Tier 2", "EQ04 surgery TWL 24 Tier 1",
    "EQ05 surgery TWL 36 Tier 2", "EQ06 surgery TWL 36 Tier 1", "EQ07 surgery T2D_REMISSION 12 null",
    "EQ08 surgery T2D_REMISSION 12 null", "EQ09 surgery BP_REMISSION 12 null", "EQ10 medication TWL 12 Tier 2",
    "EQ11 medication TWL 12 Tier 1", "EQ12 medication TWL 12 null", "EQ13 medication TWL 12 null", "EQ14 medication TWL 24 Tier 2",
    "EQ15 medication TWL 24 Tier 1", "EQ16 medication DIABETES_CONTROL 12 null", "EQ17 medication BP_REMISSION 12 null",
  ]);
  assert.deepEqual(EQUATIONS.filter((e) => e.sbpFallback !== null).map((e) => [e.id, e.sbpFallback]), [["EQ02", 126], ["EQ04", 126], ["EQ06", 126]]);
  assert.deepEqual(EQUATIONS.filter((e) => e.expectedTerms !== null).map((e) => [e.id, e.expectedTerms]), [["EQ16", 11]]);
  assert.deepEqual(EQUATIONS.filter((e) => e.forbiddenPredictors.length).map((e) => [e.id, ...e.forbiddenPredictors]), [["EQ17", "former_smoking"]]);
});
