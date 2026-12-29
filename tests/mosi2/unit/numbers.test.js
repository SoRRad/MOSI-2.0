/** Missing, invalid and valid numbers stay separate at every layer. Expected results are written out from the rules. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { QUESTIONS } from "../../../mosi2/assets/js/app/schema.js";
import { EQUATIONS, getEquation } from "../../../mosi2/assets/js/domain/registry.js";
import { scoreEquation } from "../../../mosi2/assets/js/domain/scoring.js";
import { stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { INVALID, parseDecimal } from "../../../mosi2/assets/js/domain/units.js";
import { buildCase, buildPredictors, readNumber } from "../../../mosi2/assets/js/domain/validation.js";
import { APPROVED_MODELS } from "../../../mosi2/models/approved-models.js";

const { model } = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const UNREADABLE = ["abc", "120abc", "120/80", "-", ".", "120.", "1e", "1e2", "NaN", "Infinity", "-120", "+120", "120 mmHg", "120,5", "1,200", "0x78", "１２０", "12 0"];
const NOT_NUMBERS = [NaN, Infinity, -Infinity, true, false, "120", "", [120], {}, INVALID];
const base = { adult: "yes", bmi: 37, htn: "present", lipids: "not_established", osa: "not_established", glycemia: "not_established", organReview: "none" };
const form = { ...base, bmi: undefined, bmiMethod: "direct", bmiDirect: "37" };
const numeric = QUESTIONS.filter((q) => q.type === "number");

test("parser: blank is missing, partial or mixed text is unreadable, and other types are not converted", () => {
  for (const x of ["", "  ", "\t", null, undefined]) assert.equal(parseDecimal(x), null);
  for (const x of [...UNREADABLE, true, false, [120], [], {}, Infinity]) assert.ok(Number.isNaN(parseDecimal(x)), JSON.stringify(x));
  for (const [x, want] of [["120", 120], [" 120 ", 120], ["0", 0], ["120.5", 120.5], [".5", 0.5], ["007", 7]]) assert.equal(parseDecimal(x), want);
});

test("every number field keeps the three states apart", () => {
  for (const q of numeric) {
    assert.deepEqual(readNumber(q, " "), { state: "missing" }, q.id);
    for (const x of UNREADABLE) assert.equal(readNumber(q, x).state, "invalid", `${q.id} ${x}`);
    assert.deepEqual(readNumber(q, String(q.max)), { state: "valid", value: q.max }, q.id);
    assert.equal(readNumber(q, String(q.max + 1)).state, "invalid", q.id);
    assert.ok(readNumber(q, "abc").message);
  }
  assert.equal(readNumber(numeric.find((q) => q.id === "dialysisDays"), "0").state, "valid", "zero days is a real answer");
  assert.equal(readNumber(numeric.find((q) => q.id === "dialysisDays"), "4.5").state, "invalid");
});

test("an unusable form number reaches staging as unusable, never as missing", () => {
  for (const x of UNREADABLE) {
    for (const raw of [{ ...form, bmiDirect: x }, { ...form, fib4: x }, { ...form, bmiMethod: "metric", heightCm: "170", weightKg: x },
      { ...form, bmiMethod: "us", heightFt: "5", heightIn: x, weightLb: "250" }]) {
      const { input, errors, missing } = buildCase(raw);
      assert.equal(errors.length, 1);
      assert.deepEqual(missing, []);
      const s = stageCase(input);
      assert.deepEqual([s.status, s.exactStage, s.stages], ["invalid_input", null, undefined], x);
    }
  }
  assert.equal(stageCase(buildCase({ ...form, fib4: " " }).input).exactStage, "I", "a blank optional test is only missing");
});

test("staging refuses unusable numbers from a direct caller", () => {
  assert.equal(stageCase(base).exactStage, "I");
  for (const x of NOT_NUMBERS) {
    for (const field of ["bmi", "fib4", "dialysisDays"]) assert.equal(stageCase({ ...base, [field]: x }).status, "invalid_input", `${field} ${String(x)}`);
  }
  for (const x of [undefined, null]) {
    assert.equal(stageCase({ ...base, bmi: x }).code, "BMI_MISSING");
    for (const id of ["fib4", "egfr", "uacr"]) {
      const s = stageCase({ ...base, [id]: x });
      assert.deepEqual([s.exactStage, s.trace.find((r) => r.route === id).state], ["I", "not_measured"], id);
    }
  }
  assert.equal(stageCase({ ...base, bmi: 0 }).status, "invalid_input");
  assert.equal(stageCase({ ...base, bmi: 29.9999 }).code, "BMI_BELOW_30");
});

const score = (id, sbp) => {
  const equation = getEquation(id);
  /* EQ16 has a fixed number of terms, so its synthetic model is built from 11 copies of one. */
  const terms = equation.expectedTerms ? Array.from({ length: equation.expectedTerms }, () => model.terms[0]) : model.terms;
  return scoreEquation({ equation, model: { ...model, equationId: id, terms }, values: { x1: 42, group: "a", sbp }, staging: stageCase(base), input: base, cutoffConfirmed: true });
};

test("only a missing SBP may become 126, and only in EQ02, EQ04 and EQ06", () => {
  for (const { id } of EQUATIONS) {
    const allowed = ["EQ02", "EQ04", "EQ06"].includes(id);
    for (const missing of [null, undefined]) {
      const r = score(id, missing);
      assert.equal(r.status, allowed ? "ok" : "blocked", id);
      if (allowed) assert.deepEqual(r.substitutions.map((x) => [x.predictor, x.value]), [["sbp", 126]]);
      else assert.deepEqual(r.reasons.map((x) => x.code), ["PREDICTOR_MISSING"], id);
    }
    for (const bad of [...NOT_NUMBERS, 0, 49, 301]) {
      const r = score(id, bad);
      assert.equal(r.status, "blocked", `${id} ${String(bad)}`);
      assert.deepEqual(r.reasons.map((x) => x.code), ["PREDICTOR_INVALID"], id);
      assert.equal(r.probability, undefined);
    }
    assert.deepEqual(score(id, 120).substitutions, [], "a measured value is used as it is");
  }
});

test("from typed text to score: blank SBP falls back, unusable SBP blocks", () => {
  const run = (sbp) => {
    const { values, errors } = buildPredictors(model, { x1: "42", group: "a", sbp });
    const r = scoreEquation({ equation: getEquation("EQ02"), model, values, staging: stageCase(base), input: base, cutoffConfirmed: true });
    return [r.status, errors.length];
  };
  for (const x of ["", "  ", undefined]) assert.deepEqual(run(x), ["ok", 0]);
  for (const x of [...UNREADABLE, "0", "20", "900"]) assert.deepEqual(run(x), ["blocked", 1], x);
});

test("a measured value beyond the training bounds is limited by the model, not replaced", () => {
  const at = (sbp) => score("EQ02", sbp).linearPredictor;
  assert.equal(at(200), at(180), "limited at the saved upper bound");
  assert.notEqual(at(200), at(null));
  assert.deepEqual(score("EQ02", 200).substitutions, []);
});

test("with no approved models, a direct call never gives a number", () => {
  assert.equal(Object.keys(APPROVED_MODELS).length, 0);
  for (const equation of EQUATIONS) {
    const r = scoreEquation({ equation, model: APPROVED_MODELS[equation.id], values: { sbp: 120 }, staging: stageCase(base), input: base, cutoffConfirmed: true });
    assert.deepEqual([r.status, r.probability], ["unavailable", undefined]);
  }
});

/* Release fixtures from the owner's completion work order. */
const organ = { ...base, organReview: "enter", ckd: "not_established", dialysis: "not_established", cirrhosis: "not_established", cardiac: "not_established", stroke: "not_established", transplant: "none" };
const past = (days, extra) => ({ ...organ, dialysis: "maintenance", dialysisRecency: "beyond", dialysisDays: days, recovery: "not_met", ...extra });

test("past maintenance dialysis without recovery is Stage III or IV, never one of them", () => {
  for (const days of [46, 60, 90, 91, 400, 5000]) {
    const s = stageCase(past(days));
    assert.deepEqual([s.status, s.exactStage, s.stages], ["possible", null, ["III", "IV"]], days);
  }
  assert.equal(stageCase({ ...organ, dialysis: "maintenance", dialysisRecency: "within", dialysisDays: 45 }).exactStage, "IV");
  assert.equal(stageCase(past(400, { egfr: "below15" })).exactStage, "IV", "independent current failure");
  assert.equal(stageCase(past(400, { transplant: "kidney", graft: "failed" })).exactStage, "IV");
  assert.deepEqual(stageCase(past(400, { egfr: "not_met" })).stages, ["III", "IV"], "eGFR that misses the failure criterion is not recovery");
});

test("a stage-dependent equation is not scored for Stage III or IV", () => {
  const input = past(120);
  const r = scoreEquation({ equation: getEquation("EQ02"), model, values: { x1: 42, group: "a", sbp: 120 }, staging: stageCase(input), input, cutoffConfirmed: true });
  assert.deepEqual([r.status, r.reasons.map((x) => x.code)], ["blocked", ["STAGE_NOT_EXACT"]]);
});

test("recovery returns the case to the ordinary kidney rules, not to Si0", () => {
  const recovered = (extra) => stageCase(past(400, { recovery: "met", ...extra }));
  assert.equal(recovered().exactStage, "I");
  assert.equal(recovered({ ckd: "present" }).exactStage, "III");
  assert.equal(recovered({ egfr: "below60" }).exactStage, "III");
  assert.equal(recovered({ transplant: "kidney", graft: "functioning" }).exactStage, "III");
});

test("acute, planned or unspecified dialysis gets no floor", () => {
  assert.equal(stageCase({ ...organ, dialysis: "nonqualifying" }).exactStage, "I");
});

test("transplant and diagnosis fixtures", () => {
  assert.equal(stageCase({ ...organ, transplant: "liver", graft: "functioning" }).exactStage, "I");
  assert.equal(stageCase({ ...organ, transplant: "liver", graft: "failed" }).exactStage, "IV");
  /* eGFR 20 to 29: persistently below 60, not below 15 */
  assert.equal(stageCase({ ...organ, transplant: "kidney", graft: "functioning", egfr: "below60" }).exactStage, "III");
  assert.deepEqual(stageCase({ ...organ, ckd: "present" }).si.tiers, [2]);
});

test("staging refuses answers that are not on the list, out of range, or contradictory", () => {
  const answers = ["htn", "lipids", "osa", "glycemia", "organReview", "ckd", "microvascular", "dialysis", "dialysisRecency", "recovery", "cirrhosis", "cardiac", "stroke", "transplant", "graft", "egfr", "uacr"];
  for (const id of answers) {
    for (const x of ["yes", "", true, 1, {}, "constructor"]) assert.equal(stageCase({ ...organ, [id]: x }).status, "invalid_input", `${id} ${String(x)}`);
  }
  for (const bad of [{ bmi: 1e9 }, { fib4: 5000 }, { dialysis: "maintenance", dialysisRecency: "within", dialysisDays: 200 },
    { dialysis: "maintenance", dialysisRecency: "beyond", dialysisDays: 50, recovery: "met" }, { recovery: "met", egfr: "below15" }]) {
    assert.equal(stageCase({ ...organ, ...bad }).status, "invalid_input", JSON.stringify(bad));
  }
});

test("a missing answer stays open and never counts as no", () => {
  for (const id of ["htn", "lipids", "osa", "glycemia"]) {
    const s = stageCase({ ...base, [id]: undefined, ...(id === "htn" ? { lipids: "present" } : {}) });
    assert.deepEqual([s.exactStage, s.stages], [null, ["I", "II"]], id);
  }
});

test("only an explicit true confirms the evidence cutoff", () => {
  for (const x of ["false", "no", "true", [], {}, 1, NaN, false, undefined]) {
    const r = scoreEquation({ equation: getEquation("EQ02"), model, values: { x1: 42, group: "a", sbp: 120 }, staging: stageCase(base), input: base, cutoffConfirmed: x });
    assert.deepEqual(r.reasons?.map((y) => y.code), ["CUTOFF_NOT_CONFIRMED"], String(x));
  }
});

test("a height and weight that give an impossible BMI are an error, not a stage", () => {
  assert.deepEqual(buildCase({ ...form, bmiMethod: "metric", heightCm: "100", weightKg: "300" }).errors.map((e) => e.field), ["heightCm"]);
});

/* Source-alignment order: three edge cases. */
test("unknown dialysis keeps known injury and never sets a tier of its own", () => {
  const tiers = (extra) => stageCase({ ...organ, dialysis: "unknown", ...extra }).si.tiers;
  assert.deepEqual(tiers(), [0, 2, 3]);
  assert.deepEqual(tiers({ glycemia: "t2d", microvascular: "present" }), [1, 2, 3]);
  assert.deepEqual(tiers({ ckd: "present" }), [2, 3]);
  assert.deepEqual(tiers({ transplant: "kidney", graft: "functioning" }), [2, 3]);
  assert.equal(stageCase({ ...organ, dialysis: "unknown", transplant: "heart", graft: "failed" }).exactStage, "IV");
  assert.equal(stageCase({ ...organ, dialysis: "unknown", egfr: "below15" }).exactStage, "IV");
});

test("failure without a named organ is not Stage IV, and says why the organ matters", () => {
  const s = stageCase({ ...organ, transplant: "unspecified", graft: "failed" });
  assert.deepEqual([s.exactStage, s.stages, s.settle], [null, ["I", "III", "IV"], ["transplant"]]);
  assert.match(s.trace.find((r) => r.route === "transplant").text, /Only current failure of a named organ/);
  assert.equal(stageCase({ ...organ, transplant: "unspecified", graft: "failed", dialysis: "maintenance", dialysisRecency: "within" }).exactStage, "IV");
  assert.equal(stageCase({ ...organ, transplant: "unspecified", graft: "failed", egfr: "below15" }).exactStage, "IV");
});

test("type 1 diabetes alone adds no O point; another type is never type 2", () => {
  const o = (glycemia, extra) => stageCase({ ...base, glycemia, ...extra });
  assert.deepEqual(o("t1d").o, { min: 1, max: 1 });
  assert.equal(o("t1d").exactStage, "I");
  assert.deepEqual(o("other").o, { min: 1, max: 2 });
  assert.deepEqual(o("lab").o, { min: 2, max: 2 });
  for (const g of ["t1d", "other", "lab"]) assert.deepEqual(o(g, { uacr: "persistent" }).si.tiers, [0], g);
});
