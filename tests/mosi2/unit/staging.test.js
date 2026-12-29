import assert from "node:assert/strict";
import test from "node:test";
import { EXAMPLES } from "../../../mosi2/assets/js/app/examples.js";
import { EQUATIONS } from "../../../mosi2/assets/js/domain/registry.js";
import { deriveO, stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { bmiFromMetric, bmiFromUs, parseDecimal } from "../../../mosi2/assets/js/domain/units.js";
import { buildCase } from "../../../mosi2/assets/js/domain/validation.js";
import { components, displayBmi, drivers, ruleText, unresolved } from "../../../mosi2/assets/js/reporting/describe.js";

const base = {
  adult: "yes", bmi: 36, htn: "present", lipids: "not_established", osa: "not_established", dysglycemia: "not_established",
  siReviewer: "si0", uacr: "not_positive", fib4Status: "value", fib4: 1, persistentEgfr: "not_established",
  dialysis: "none", transplant: "none",
};
const run = (over = {}) => stageCase({ ...base, ...over });
const stages = (over, expected) => assert.deepEqual(run(over).stages, expected, JSON.stringify(over));
const dialysis = (over = {}) => ({ dialysis: "established", dialysisLast: "days", dialysisDays: 3, recovery: "none", ...over });
const tx = (over = {}) => ({ transplant: "yes", txOrgan: "kidney", txFunction: "functioning", txTiming: "before", ...over });

test("scope", () => {
  assert.equal(run({ bmi: 29.9999 }).code, "BMI_BELOW_30");
  assert.equal(run({ bmi: 29.9999 }).stages, undefined);
  assert.equal(run({ adult: "no" }).status, "out_of_scope");
  assert.equal(run({ adult: "unknown" }).status, "scope_unresolved");
  assert.equal(run({ bmi: 30 }).m, 1);
});

test("O burden", () => {
  assert.deepEqual(deriveO({ ...base, lipids: "unknown", osa: "conflicting" }), { min: 1, max: 3 });
  const all = { htn: "present", lipids: "present", osa: "present", dysglycemia: "present" };
  assert.equal(components(run(all))[1].code, "O3");
  assert.equal(run(all).o.max, 4);
  stages({ lipids: "unknown" }, ["I", "II"]);
  stages({ bmi: 42, lipids: "unknown" }, ["II"]);
});

test("Si1 escalates at BMI 45 or three conditions", () => {
  const si1 = { siReviewer: "si1" };
  stages({ ...si1, bmi: 44.9999 }, ["II"]);
  stages({ ...si1, bmi: 45 }, ["III"]);
  stages({ ...si1, lipids: "present" }, ["II"]);
  stages({ ...si1, lipids: "present", osa: "present" }, ["III"]);
  assert.match(ruleText(run({ ...si1, bmi: 45 })), /BMI of 45/);
});

test("FIB-4 and UACR", () => {
  stages({ fib4: 2.67 }, ["I"]);
  stages({ fib4: 2.6701 }, ["III"]);
  stages({ fib4Status: "not_assessed" }, ["I", "III"]);
  stages({ uacr: "unmeasured" }, ["I", "II", "III"]);
  stages({ uacr: "unmeasured", siReviewer: "si2" }, ["III"]);
});

test("dialysis", () => {
  stages(dialysis(), ["IV"]);
  stages(dialysis({ dialysisDays: 0 }), ["IV"]);
  stages(dialysis({ dialysisDays: 45 }), ["IV"]);
  stages(dialysis({ dialysisDays: 46 }), ["I", "IV"]);
  stages(dialysis({ dialysisDays: 90 }), ["I", "IV"]);
  stages(dialysis({ dialysisDays: 91 }), ["I", "IV"]);
  stages(dialysis({ dialysisAcute: "yes" }), ["IV"]);
  stages(dialysis({ dialysisDays: 200, recovery: "sustained" }), ["I"]);
  stages(dialysis({ dialysisDays: 200, recovery: "single" }), ["I", "IV"]);
  stages(dialysis({ recovery: "single" }), ["IV"]);
  stages(dialysis({ recovery: "sustained" }), ["I", "IV"]);
  stages(dialysis({ dialysisLast: "unknown", dialysisDays: undefined }), ["I", "IV"]);
  stages({ dialysis: "acute_only" }, ["I"]);
  stages({ dialysis: "generic" }, ["I", "IV"]);
  stages({ dialysis: "unknown" }, ["I", "IV"]);
});

test("persistent eGFR", () => {
  stages({ persistentEgfr: "established" }, ["IV"]);
  stages({ persistentEgfr: "single" }, ["I", "IV"]);
});

test("transplant", () => {
  stages(tx({ txOrgan: "nonkidney" }), ["I"]);
  stages(tx(), ["III"]);
  stages(tx({ txFunction: "failed" }), ["IV"]);
  stages(tx({ txFunction: "unknown" }), ["III", "IV"]);
  stages({ ...tx(), ...dialysis() }, ["IV"]);
  stages(tx({ txOrgan: "tissue", txFunction: undefined, txTiming: undefined }), ["I"]);
  stages(tx({ txOrgan: "unknown" }), ["I", "III"]);
  stages(tx({ txOrgan: "nonkidney", txFunction: "unknown" }), ["I", "II", "III", "IV"]);
  stages(tx({ txTiming: "uncertain" }), ["I", "III"]);
  stages(tx({ txTiming: "after" }), ["I"]);
  stages({ transplant: "unknown" }, ["I", "II", "III", "IV"]);
  for (const txSignals of ["yes", "no", "unknown"]) {
    stages(tx({ txOrgan: "nonkidney", txSignals }), ["I"]);
    stages(tx({ txSignals }), ["III"]);
  }
});

test("fully unknown evidence is never resolved to one stage", () => {
  const r = run({ siReviewer: "unknown" });
  assert.equal(r.status, "possible");
  assert.deepEqual(r.stages, ["I", "II", "III", "IV"]);
});

test("positive UACR rules out Si0 when the reviewer tier is open", () => {
  for (const siReviewer of ["unknown", "conflicting"]) stages({ siReviewer, uacr: "positive" }, ["II", "III", "IV"]);
  stages({ siReviewer: "si1", uacr: "positive" }, ["II"]);
});

test("explanations agree with the result", () => {
  const gaps = { siReviewer: "unknown", uacr: "unmeasured", fib4Status: "not_assessed" };
  const settled = run({ ...gaps, ...dialysis() });
  assert.equal(settled.status, "exact");
  assert.equal(drivers(settled).length, 1);
  assert.match(drivers(settled)[0], /Maintenance dialysis was active/);
  assert.equal(unresolved(settled).note, "These gaps do not change the stage.");
  assert.equal(unresolved(settled).items.length, 3);
  assert.match(drivers(run({ lipids: "unknown" }))[0], /conditions are unknown/);
  assert.match(unresolved(run({ adult: "unknown" })).items[0], /Adult status is unknown/);
  assert.match(unresolved(run({ bmi: 25 })).note, /outside scope/);
  assert.equal(unresolved(run()).note, "None.");
});

test("units", () => {
  assert.equal(bmiFromMetric(89.6, 160), 35);
  assert.ok(Math.abs(bmiFromUs(220.462262184878, 5, 10.8661417322835) - bmiFromMetric(100, 180)) < 1e-9);
  assert.equal(parseDecimal(""), null);
  for (const bad of ["42,5", "1e3", "-4", "abc", "."]) assert.ok(Number.isNaN(parseDecimal(bad)), bad);
  assert.equal(displayBmi(34.9999), "34.99");
  assert.equal(displayBmi(35), "35.00");
});

test("form values", () => {
  const { errors } = buildCase({});
  assert.ok(errors.length > 5);
  assert.ok(errors.every((e) => e.message));
  const raw = { ...EXAMPLES[0].values };
  assert.deepEqual(buildCase(raw).errors, []);
  assert.equal(buildCase({ ...raw, bmiMethod: "metric", heightCm: "160", weightKg: "89.6" }).input.bmi, 35);
  assert.equal(buildCase({ ...raw, uacr: "positive" }).errors[0].field, "siReviewer");
  assert.equal(buildCase({ ...raw, bmiDirect: "42,5" }).errors[0].field, "bmiDirect");
});

test("examples give their intended stages", () => {
  const got = EXAMPLES.map((e) => stageCase(buildCase(e.values).input).stages.join("/"));
  assert.deepEqual(got, ["I", "III", "IV", "I/II/III"]);
});

test("registry covers the 17 endpoints", () => {
  const key = (e) => `${e.id} ${e.modality} ${e.endpoint.kind} ${e.endpoint.months} ${e.tier}`;
  assert.equal(EQUATIONS.length, 17);
  assert.equal(EQUATIONS.filter((e) => e.modality === "surgery").length, 9);
  assert.equal(key(EQUATIONS[4]), "EQ05 surgery TWL 36 Tier 2");
  assert.equal(key(EQUATIONS[13]), "EQ14 medication TWL 24 Tier 2");
  assert.equal(key(EQUATIONS[15]), "EQ16 medication DIABETES_CONTROL 12 null");
  assert.match(EQUATIONS[11].endpoint.label, /5%/);
  assert.match(EQUATIONS[12].endpoint.label, /15%/);
});
