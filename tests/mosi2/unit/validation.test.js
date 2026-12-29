import assert from "node:assert/strict";
import test from "node:test";
import { stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { buildCase } from "../../../mosi2/assets/js/domain/validation.js";

const DISEASES = { ckd: "not_established", cirrhosis: "not_established", cardiac: "not_established", stroke: "not_established" };
const none = {
  adult: "yes", bmiMethod: "direct", bmiDirect: "36", htn: "present", lipids: "not_established", osa: "not_established",
  glycemia: "not_established", organReview: "none",
};
const enter = { ...none, organReview: "enter", ...DISEASES, dialysis: "not_established", transplant: "none" };
const past = (over = {}) => ({ ...enter, dialysis: "maintenance", dialysisRecency: "beyond", recovery: "not_met", ...over });

const clean = (raw) => {
  const r = buildCase(raw);
  assert.deepEqual([r.errors, r.missing], [[], []], JSON.stringify(raw));
  return r.input;
};
const stagesOf = (raw) => stageCase(clean(raw)).stages;
const errorFields = (raw) => {
  const { errors } = buildCase(raw);
  for (const e of errors) assert.ok(e.message, `message for ${e.field}`);
  return [...new Set(errors.map((e) => e.field))].sort();
};
const missing = (raw) => [...buildCase(raw).missing].sort();

test("a complete form gives no errors and nothing missing", () => {
  const input = clean(none);
  assert.equal(input.bmi, 36);
  assert.equal(input.glycemia, "not_established");
  assert.deepEqual(stageCase(input).stages, ["I"]);
  assert.deepEqual(stagesOf(enter), ["I"]);
});

test("unanswered questions are reported as missing, never read as No", () => {
  const r = buildCase({});
  assert.deepEqual(r.errors, []);
  for (const id of ["adult", "htn", "lipids", "osa", "glycemia", "organReview"]) {
    assert.ok(r.missing.includes(id), id);
    assert.notEqual(r.input[id], "no");
    assert.notEqual(r.input[id], "not_established");
    assert.deepEqual(missing({ ...none, [id]: undefined }), [id]);
    assert.deepEqual(missing({ ...none, [id]: "" }), [id]);
  }
});

test("choosing to enter diagnoses makes each organ question required", () => {
  const start = { ...none, organReview: "enter" };
  assert.deepEqual(missing(start), ["cardiac", "cirrhosis", "ckd", "dialysis", "stroke", "transplant"]);
  for (const glycemia of ["t2d", "unknown"]) assert.ok(missing({ ...start, glycemia }).includes("microvascular"), glycemia);
  for (const glycemia of ["prediabetes", "lab", "not_established"]) assert.ok(!missing({ ...start, glycemia }).includes("microvascular"), glycemia);
});

test("follow-up questions become required only when they are shown", () => {
  assert.deepEqual(missing({ ...enter, dialysis: "maintenance", dialysisRecency: "within" }), []);
  assert.deepEqual(missing({ ...enter, dialysis: "maintenance", dialysisRecency: "beyond" }), ["recovery"]);
  assert.deepEqual(missing({ ...enter, dialysis: "maintenance", dialysisRecency: "unknown" }), ["recovery"]);
  assert.ok(missing({ ...enter, dialysis: "maintenance" }).includes("dialysisRecency"));
  for (const transplant of ["kidney", "liver", "heart", "lung", "pancreas", "intestine", "multiple_nonkidney", "unspecified"]) {
    assert.deepEqual(missing({ ...enter, transplant }), ["graft"], transplant);
  }
  for (const transplant of ["none", "tissue", "unknown"]) assert.deepEqual(missing({ ...enter, transplant }), [], transplant);
});

test("case 6: optional labs and the optional day count are never reported as missing", () => {
  for (const raw of [{}, none, enter, past()]) {
    for (const id of ["uacr", "fib4", "egfr", "dialysisDays"]) assert.ok(!buildCase(raw).missing.includes(id), id);
  }
  const input = clean({ ...none, uacr: "", egfr: "", fib4: "" });
  for (const id of ["uacr", "fib4", "egfr"]) assert.equal(input[id], undefined, id);
});

test("optional labs count whatever the organ review answer is", () => {
  assert.deepEqual(stagesOf({ ...none, egfr: "below60" }), ["III"]);
  assert.deepEqual(stagesOf({ ...none, egfr: "below15" }), ["IV"]);
  assert.deepEqual(stagesOf({ ...none, htn: "not_established", glycemia: "t2d", uacr: "persistent" }), ["II"]);
  assert.deepEqual(stagesOf({ ...none, organReview: "unknown", egfr: "below15" }), ["IV"]);
});

test("case 8: FIB-4 text is read exactly", () => {
  assert.equal(clean({ ...none, fib4: "2.67" }).fib4, 2.67);
  assert.deepEqual(stagesOf({ ...none, fib4: "2.67" }), ["I"]);
  assert.deepEqual(stagesOf({ ...none, fib4: "2.6700001" }), ["III"]);
});

test("BMI comes from the chosen method, unrounded", () => {
  assert.equal(clean({ ...none, bmiDirect: "39.9999999" }).bmi, 39.9999999);
  assert.equal(clean({ ...none, bmiMethod: "metric", heightCm: "160", weightKg: "89.6" }).bmi, 35);
  const us = clean({ ...none, bmiMethod: "us", heightFt: "5", heightIn: "10", weightLb: "250" }).bmi;
  assert.ok(Math.abs(us - (250 * 0.45359237) / 1.778 ** 2) < 1e-12);
  const below = clean({ ...none, bmiDirect: "29.9999999" });
  assert.equal(stageCase(below).code, "BMI_BELOW_30");
});

test("case 21: values left behind by another BMI method are ignored", () => {
  const left = { bmiDirect: "abc", heightCm: "160", weightKg: "89.6", heightFt: "x", weightLb: "9999999" };
  assert.equal(clean({ ...none, ...left, bmiMethod: "metric" }).bmi, 35);
  assert.equal(clean({ ...none, heightCm: "abc", weightKg: "-3" }).bmi, 36);
  assert.deepEqual(missing({ ...none, bmiMethod: "metric" }), ["heightCm", "weightKg"]);
});

test("case 21: unreadable or impossible numbers are errors and never reach the case as NaN", () => {
  for (const bmiDirect of ["42,5", "1e3", "abc", "-36", "0", "100000"]) {
    assert.deepEqual(errorFields({ ...none, bmiDirect }), ["bmiDirect"], bmiDirect);
    assert.ok(!Number.isNaN(buildCase({ ...none, bmiDirect }).input.bmi), bmiDirect);
  }
  for (const fib4 of ["2,67", "abc", "-1"]) {
    assert.deepEqual(errorFields({ ...none, fib4 }), ["fib4"], fib4);
    assert.ok(!Number.isNaN(buildCase({ ...none, fib4 }).input.fib4), fib4);
  }
  assert.deepEqual(errorFields({ ...none, bmiMethod: "metric", heightCm: "abc", weightKg: "90" }), ["heightCm"]);
  assert.deepEqual(errorFields({ ...none, bmiMethod: "metric", heightCm: "160", weightKg: "0" }), ["weightKg"]);
});

test("case 21: diagnosis answers hidden by the organ review are ignored", () => {
  const stale = { ckd: "present", cirrhosis: "present", dialysis: "maintenance", dialysisRecency: "within", transplant: "kidney", graft: "failed" };
  for (const organReview of ["none", "unknown"]) {
    const input = clean({ ...none, ...stale, organReview });
    for (const id of Object.keys(stale)) assert.notEqual(input[id], stale[id], `${organReview} ${id}`);
    assert.deepEqual(stageCase(input), stageCase(clean({ ...none, organReview })), organReview);
  }
  assert.deepEqual(stagesOf({ ...none, ...stale }), ["I"]);
});

test("case 21: a hidden microvascular answer is ignored once T2D is ruled out", () => {
  const raw = { ...enter, htn: "not_established", microvascular: "present" };
  assert.deepEqual(stagesOf({ ...raw, glycemia: "t2d" }), ["II"]);
  for (const glycemia of ["prediabetes", "lab", "not_established"]) {
    assert.equal(clean({ ...raw, glycemia }).microvascular, undefined, glycemia);
    assert.deepEqual(stagesOf({ ...raw, glycemia }), ["I"], glycemia);
  }
});

test("case 21: hidden dialysis and graft details are ignored after the parent changes", () => {
  const details = { dialysisRecency: "within", dialysisDays: "3", recovery: "met", graft: "failed" };
  for (const dialysis of ["not_established", "nonqualifying"]) {
    const input = clean({ ...enter, ...details, dialysis });
    for (const id of Object.keys(details)) assert.equal(input[id], undefined, id);
    assert.deepEqual(stageCase(input).stages, ["I"], dialysis);
  }
  for (const transplant of ["none", "tissue"]) assert.deepEqual(stagesOf({ ...enter, transplant, graft: "failed" }), ["I"], transplant);
  // recovery is not asked for current dialysis, so an old answer cannot lower the stage
  assert.deepEqual(stagesOf({ ...enter, dialysis: "maintenance", dialysisRecency: "within", recovery: "met" }), ["IV"]);
  // the day count is not asked when timing is unknown
  const open = clean({ ...enter, dialysis: "maintenance", dialysisRecency: "unknown", dialysisDays: "3", recovery: "not_met" });
  assert.equal(open.dialysisDays, undefined);
  assert.deepEqual(stageCase(open).stages, ["III", "IV"]);
});

test("hidden answers never raise contradiction errors", () => {
  assert.deepEqual(buildCase({ ...none, dialysis: "maintenance", dialysisRecency: "beyond", dialysisDays: "3", recovery: "met", egfr: "below15" }).errors, []);
  assert.deepEqual(buildCase({ ...enter, dialysis: "not_established", dialysisRecency: "within", dialysisDays: "400" }).errors, []);
  assert.deepEqual(buildCase({ ...enter, dialysis: "maintenance", dialysisRecency: "within", recovery: "met", egfr: "below15" }).errors, []);
});

test("case 11: the day count must agree with the 45-day answer", () => {
  const within = (dialysisDays) => ({ ...enter, dialysis: "maintenance", dialysisRecency: "within", dialysisDays });
  assert.equal(clean(within("0")).dialysisDays, 0);
  assert.equal(clean(within("45")).dialysisDays, 45);
  assert.deepEqual(errorFields(within("46")), ["dialysisDays"]);
  assert.deepEqual(errorFields(within("90")), ["dialysisDays"]);
  assert.deepEqual(errorFields(past({ dialysisDays: "45" })), ["dialysisDays"]);
  for (const days of ["46", "60", "61", "90", "91"]) {
    assert.equal(clean(past({ dialysisDays: days })).dialysisDays, Number(days));
    assert.deepEqual(stagesOf(past({ dialysisDays: days })), ["III", "IV"], days);
  }
  for (const days of ["3.5", "abc", "-1"]) assert.deepEqual(errorFields(past({ dialysisDays: days })), ["dialysisDays"], days);
});

test("case 11: recovery needs at least 61 days since the last dialysis", () => {
  const recovered = (over) => past({ recovery: "met", ...over });
  assert.deepEqual(errorFields(recovered({ dialysisDays: "46" })), ["recovery"]);
  assert.deepEqual(errorFields(recovered({ dialysisDays: "60" })), ["recovery"]);
  for (const days of ["61", "90", "91"]) assert.deepEqual(stagesOf(recovered({ dialysisDays: days })), ["I"], days);
  assert.deepEqual(stagesOf(recovered()), ["I"]);
});

test("case 9: recovery contradicts a persistent eGFR below 15", () => {
  for (const dialysisRecency of ["beyond", "unknown"]) {
    assert.deepEqual(errorFields(past({ dialysisRecency, recovery: "met", egfr: "below15" })), ["recovery"]);
    assert.deepEqual(errorFields(past({ dialysisRecency, recovery: "not_met", egfr: "below15" })), []);
  }
  assert.deepEqual(stagesOf(past({ recovery: "met", egfr: "below60" })), ["III"]);
});

test("case 16: fields that are not evidence questions do not enter the case", () => {
  const input = clean({ ...enter, modality: "surgery", siReviewer: "si3", stage_lin: "3" });
  for (const id of ["modality", "siReviewer", "stage_lin"]) assert.equal(input[id], undefined, id);
  assert.deepEqual(stageCase(input), stageCase(clean(enter)));
});
