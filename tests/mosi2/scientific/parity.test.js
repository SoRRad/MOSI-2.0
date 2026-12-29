import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getEquation } from "../../../mosi2/assets/js/domain/registry.js";
import { logistic, rcsColumn, scoreEquation, validateModel } from "../../../mosi2/assets/js/domain/scoring.js";
import { assignStage, mClass } from "../../../mosi2/assets/js/domain/staging.js";

const ref = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const TOLERANCE = 1e-10; // absolute probability error, set before the first comparison
const exact = (stage) => ({ status: "exact", stages: [stage] });
const eq02 = getEquation("EQ02");
const clone = (over = {}) => ({ ...structuredClone(ref.model), ...over });

test(`staging matches the reference table (${ref.staging.length} combinations)`, () => {
  assert.equal(ref.staging.length, 340);
  for (const c of ref.staging) {
    assert.equal(mClass(c.bmi), c.m, `M at BMI ${c.bmi}`);
    assert.equal(assignStage(c.bmi, c.o, c.si), c.stage, JSON.stringify(c));
  }
});

test(`synthetic scoring matches the reference (${ref.scoring.length} cases)`, () => {
  assert.equal(ref.scoring.length, 200);
  let worst = 0;
  for (const c of ref.scoring) {
    const r = scoreEquation(eq02, ref.model, c.values, exact(c.stage));
    assert.equal(r.status, "ok");
    worst = Math.max(worst, Math.abs(r.probability - c.probability));
  }
  assert.ok(worst <= TOLERANCE, `worst error ${worst}`);
});

test("spline is zero below its first knot and linear beyond the last", () => {
  const k = [28, 42, 55, 71];
  assert.equal(rcsColumn(28, k, 0, true), 0);
  const f = (x) => rcsColumn(x, k, 0, true);
  assert.ok(Math.abs((f(100) - f(90)) - (f(90) - f(80))) < 1e-9);
});

test("logistic is stable in both tails", () => {
  assert.equal(logistic(0), 0.5);
  assert.equal(logistic(1000), 1);
  assert.equal(logistic(-1000), 0);
});

test("SBP fallback applies only to EQ02, EQ04 and EQ06", () => {
  const values = { x1: 50, sbp: null, group: "a" };
  for (let i = 1; i <= 17; i += 1) {
    const e = getEquation(`EQ${String(i).padStart(2, "0")}`);
    const r = scoreEquation(e, clone({ equationId: e.id }), values, exact("I"));
    if (["EQ02", "EQ04", "EQ06"].includes(e.id)) {
      assert.equal(r.status, "ok");
      assert.deepEqual(r.substitutions.map((s) => s.value), [126]);
    } else {
      assert.equal(r.status, "blocked", e.id);
      assert.equal(r.reasons[0].code, "PREDICTOR_MISSING");
    }
  }
});

test("missing, invalid and unknown predictor values block the score", () => {
  const run = (values, s = exact("I")) => scoreEquation(eq02, ref.model, values, s);
  assert.equal(run({ x1: null, sbp: 120, group: "a" }).status, "blocked");
  assert.equal(run({ x1: NaN, sbp: 120, group: "a" }).reasons[0].code, "PREDICTOR_INVALID");
  assert.equal(run({ x1: 50, sbp: 120, group: "unknown" }).status, "blocked");
  const open = run({ x1: 50, sbp: 120, group: "a" }, { status: "possible", stages: ["I", "II"] });
  assert.equal(open.reasons[0].code, "STAGE_NOT_EXACT");
  assert.equal(open.probability, undefined);
});

test("unusable model files are rejected", () => {
  assert.deepEqual(validateModel(eq02, ref.model), []);
  const bad = [
    { equationId: "EQ01" }, { architecture: "ALT_B" }, { sourceSha256: "x" }, { shrinkage: undefined },
    { release: { publicApproval: false, parityVerified: true } }, { release: { publicApproval: true, parityVerified: false } },
    { intercept: null }, { terms: [] },
  ];
  for (const b of bad) assert.ok(validateModel(eq02, clone(b)).length > 0, JSON.stringify(b));
  assert.equal(scoreEquation(eq02, undefined, {}, exact("I")).status, "unavailable");
});

test("EQ17 rejects a former-smoking predictor", () => {
  const m = clone({ equationId: "EQ17" });
  m.predictors.push({ name: "former_smoking", label: "Former smoking", type: "categorical", reference: "no", levels: [{ value: "no" }, { value: "yes" }] });
  assert.ok(validateModel(getEquation("EQ17"), m).some((p) => p.includes("former_smoking")));
});
