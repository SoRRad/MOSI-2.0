import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EQUATIONS, getEquation } from "../../../mosi2/assets/js/domain/registry.js";
import { scoreEquation, validateModel } from "../../../mosi2/assets/js/domain/scoring.js";
import { assignStage, mClass, stageCase } from "../../../mosi2/assets/js/domain/staging.js";
import { buildCase } from "../../../mosi2/assets/js/domain/validation.js";
import { APPROVED_MODELS } from "../../../mosi2/models/approved-models.js";

// Largest accepted absolute probability error. Fixed before the first comparison.
const TOLERANCE = 1e-10;
const ref = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const eq02 = getEquation("EQ02");
const VALUES = { x1: 50, sbp: 120, group: "a" };

/** Changed copy of the synthetic model. */
const model = (change = {}) => {
  const m = structuredClone(ref.model);
  if (typeof change === "function") { change(m); return m; }
  return { ...m, ...change };
};
const conditions = { adult: "yes", htn: "present", lipids: "not_established", osa: "not_established", glycemia: "not_established", organReview: "none" };
const organs = { ckd: "not_established", cirrhosis: "not_established", cardiac: "not_established", stroke: "not_established", dialysis: "not_established", transplant: "none" };
const INPUTS = {
  I: { ...conditions, bmi: 36 },
  II: { ...conditions, bmi: 36, lipids: "present" },
  III: { ...conditions, bmi: 36, organReview: "enter", ...organs, ckd: "present" },
  IV: { ...conditions, bmi: 36, organReview: "enter", ...organs, dialysis: "maintenance", dialysisRecency: "within" },
};
const score = ({ equation = eq02, m = ref.model, values = VALUES, input = INPUTS.I, cutoffConfirmed = true, staging = stageCase(input) } = {}) =>
  scoreEquation({ equation, model: m, values, staging, input, cutoffConfirmed });
const codes = (r) => r.reasons.map((x) => x.code);
const noProbability = (r) => {
  assert.notEqual(r.status, "ok");
  assert.equal(r.probability, undefined);
  assert.equal(r.linearPredictor, undefined);
  assert.ok(r.reasons.length > 0 && r.reasons.every((x) => x.text));
};
const blocked = (options, code) => {
  const r = score(options);
  assert.equal(r.status, "blocked", code);
  assert.ok(codes(r).includes(code), `${code} in ${codes(r)}`);
  noProbability(r);
  return r;
};
const near = (a, b, limit = 1e-12) => assert.ok(Math.abs(a - b) <= limit, `${a} is not ${b}`);
/** Model with a single term, so the linear predictor is that term. */
const single = (factors, extra = {}) => model({ intercept: 0, terms: [{ name: "only", coefficient: 1, factors }], ...extra });

// ---- staging ----

test(`stage table matches the reference (${ref.staging.length} combinations)`, () => {
  assert.equal(ref.staging.length, 340);
  for (const c of ref.staging) {
    assert.equal(mClass(c.bmi), c.m, `M at BMI ${c.bmi}`);
    assert.equal(assignStage(c.bmi, c.o, c.si), c.stage, JSON.stringify(c));
  }
});

test(`evidence cases match the reference (${ref.evidence.length} cases)`, () => {
  assert.equal(ref.evidence.length, 1764);
  const wrong = [];
  for (const c of ref.evidence) {
    const r = stageCase(c.input);
    const got = { status: r.status, stages: r.stages ?? [] };
    if (c.si) Object.assign(got, { si: r.si.tiers, o: [r.o.min, r.o.max] });
    const { input, ...expected } = c;
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push({ input, expected, got });
  }
  assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} cases differ`);
});

test("evidence cases give the same result when entered as form text", () => {
  for (const { input, stages } of ref.evidence) {
    const { bmi, ...rest } = input;
    const raw = { bmiMethod: "direct", bmiDirect: String(bmi) };
    for (const [k, v] of Object.entries(rest)) raw[k] = String(v);
    const built = buildCase(raw);
    assert.deepEqual([built.errors, built.missing], [[], []], JSON.stringify(input));
    assert.deepEqual(stageCase(built.input).stages ?? [], stages, JSON.stringify(input));
  }
});

// ---- synthetic scoring ----

test("the fixture model is labelled synthetic and is a valid file", () => {
  for (const text of [ref.model.scientificVersion, ref.model.release.approvalRecord, ref.model.release.parityFixture]) assert.match(text, /SYNTHETIC/);
  assert.deepEqual(validateModel(eq02, ref.model), []);
});

test(`synthetic scoring matches the reference within ${TOLERANCE} (${ref.scoring.length} cases)`, () => {
  assert.equal(ref.scoring.length, 200);
  let worst = 0;
  for (const c of ref.scoring) {
    const staging = stageCase(c.input);
    assert.deepEqual(staging.stages, [c.stage]);
    const r = score({ values: c.values, input: c.input, staging });
    assert.equal(r.status, "ok", JSON.stringify(c));
    assert.deepEqual(r.substitutions.map((s) => [s.predictor, s.value]), "sbp" in c.values ? [] : [["sbp", 126]]);
    worst = Math.max(worst, Math.abs(r.probability - c.probability));
  }
  assert.ok(worst <= TOLERANCE, `worst error ${worst}`);
});

test("case 19: spline values at, between and beyond the knots", () => {
  // Knots 28, 42, 71. At 42 the cubic part is 14^3 = 2744. Past 71 the slope is 6 x 14 x 43 / 2 = 1806.
  const rcs = (normalized) => ({ kind: "rcs", predictor: "x1", knots: [28, 42, 71], index: 0, normalized });
  const at = (x1, normalized = true) => {
    const m = single([rcs(normalized)]);
    m.predictors[0].pipeline = [];
    return score({ m, values: { ...VALUES, x1 } }).linearPredictor;
  };
  assert.equal(at(5), 0);
  assert.equal(at(28), 0);
  near(at(42), 2744 / 1849);
  near(at(42, false), 2744, 1e-9);
  near(at(80) - at(71), (9 * 1806) / 1849);
  near(at(200) - at(80), (120 * 1806) / 1849, 1e-10);
});

test("saved truncation bounds are applied, and only where they are saved", () => {
  const m = single([{ kind: "linear", predictor: "x1" }]);
  const lp = (mm, x1) => score({ m: mm, values: { ...VALUES, x1 } }).linearPredictor;
  assert.deepEqual([5, 20, 50, 90, 140].map((x) => lp(m, x)), [20, 20, 50, 90, 90]);
  m.predictors[0].pipeline = [];
  assert.deepEqual([5, 140].map((x) => lp(m, x)), [5, 140]);
});

test("preprocessing steps run in the saved order", () => {
  const m = single([{ kind: "linear", predictor: "x1" }]);
  const steps = [{ op: "winsorize", lower: 0, upper: 60 }, { op: "standardize", center: 10, scale: 5 }];
  m.predictors[0].pipeline = steps;
  assert.equal(score({ m, values: { ...VALUES, x1: 100 } }).linearPredictor, 10);
  m.predictors[0].pipeline = [...steps].reverse();
  assert.equal(score({ m, values: { ...VALUES, x1: 100 } }).linearPredictor, 18);
});

test("shrinkage is never applied a second time", () => {
  const plain = score();
  assert.equal(score({ m: model({ shrinkage: "incorporated" }) }).probability, plain.probability);
});

test("case 19: stage_lin is 0, 1, 2, 3 for Stages I to IV and multiplies its partner", () => {
  const alone = single([{ kind: "stage_lin" }]);
  const crossed = single([{ kind: "stage_lin" }, { kind: "linear", predictor: "x1" }]);
  Object.values(INPUTS).forEach((input, i) => {
    assert.equal(score({ m: alone, input }).linearPredictor, i);
    assert.equal(score({ m: crossed, input }).linearPredictor, i * 50);
  });
});

test("stage and stage_lin always come from staging, never from entered values", () => {
  const stray = { stage_lin: 3, stageLin: 3, stage: "IV", stages: ["IV"] };
  for (const input of Object.values(INPUTS)) {
    const expected = score({ input }).linearPredictor;
    assert.equal(score({ input, values: { ...VALUES, ...stray } }).linearPredictor, expected);
    assert.equal(score({ input: { ...input, ...stray }, staging: stageCase(input) }).linearPredictor, expected);
  }
});

test("each stage indicator is 1 only for its own stage", () => {
  for (const level of ["II", "III", "IV"]) {
    const m = single([{ kind: "stage", level }]);
    for (const [stage, input] of Object.entries(INPUTS)) assert.equal(score({ m, input }).linearPredictor, stage === level ? 1 : 0);
  }
});

test("derived predictors read the staging input and ignore entered values", () => {
  const m = single([{ kind: "linear", predictor: "bmi" }]);
  m.predictors[2].pipeline = [];
  for (const bmi of [99, null, "x"]) assert.equal(score({ m, values: { ...VALUES, bmi } }).linearPredictor, 36);
});

// ---- blocked scores ----

test("case 18: missing SBP becomes 126 only for EQ02, EQ04 and EQ06", () => {
  for (const equation of EQUATIONS) {
    const m = model({ equationId: equation.id });
    assert.deepEqual(validateModel(equation, m), [], equation.id);
    for (const values of [{ x1: 50, group: "a" }, { ...VALUES, sbp: null }]) {
      const r = score({ equation, m, values });
      if (["EQ02", "EQ04", "EQ06"].includes(equation.id)) {
        assert.equal(r.status, "ok", equation.id);
        assert.deepEqual(r.substitutions, [{ predictor: "sbp", label: "Systolic blood pressure", value: 126, unit: "mmHg" }]);
        assert.equal(r.probability, score({ equation, m, values: { ...VALUES, sbp: 126 } }).probability);
      } else {
        assert.equal(r.status, "blocked", equation.id);
        assert.deepEqual(r.reasons.map((x) => [x.code, x.field]), [["PREDICTOR_MISSING", "sbp"]], equation.id);
        noProbability(r);
      }
    }
  }
});

test("a different missing predictor is never filled in, even where SBP would be", () => {
  for (const [name, values] of [["x1", { sbp: 120, group: "a" }], ["x1", { ...VALUES, x1: null }], ["group", { x1: 50, sbp: 120 }]]) {
    const r = blocked({ values }, "PREDICTOR_MISSING");
    assert.ok(r.reasons.some((x) => x.field === name), name);
  }
});

test("case 17: an exact stage with a missing model lab gives a stage but no probability", () => {
  const m = model((x) => {
    x.predictors.push({ name: "fib4", label: "FIB-4", type: "continuous", unit: "index", min: 0, max: 50, derivedFrom: "fib4", pipeline: [] });
    x.terms.push({ name: "fib4", coefficient: 0.1, factors: [{ kind: "linear", predictor: "fib4" }] });
  });
  assert.deepEqual(validateModel(eq02, m), []);
  const input = { ...INPUTS.III, ckd: "not_established", cirrhosis: "present" };
  const staging = stageCase(input);
  assert.deepEqual([staging.status, staging.stages], ["exact", ["III"]]);
  blocked({ m, input, staging }, "PREDICTOR_MISSING");
  blocked({ m, input, staging, values: { ...VALUES, fib4: 1.2 } }, "PREDICTOR_MISSING");
  assert.equal(score({ m, input: { ...input, fib4: 1.2 } }).status, "ok");
});

test("case 22: values outside the entry limits, non-integers and unknown levels are blocked, not adjusted", () => {
  for (const values of [{ x1: 201 }, { x1: -1 }, { x1: NaN }, { x1: Infinity }, { sbp: 301 }, { sbp: NaN }, { group: "c" }, { group: "unknown" }]) {
    blocked({ values: { ...VALUES, ...values } }, "PREDICTOR_INVALID");
  }
  const whole = model((x) => { x.predictors[0].integer = true; });
  blocked({ m: whole, values: { ...VALUES, x1: 50.5 } }, "PREDICTOR_INVALID");
  assert.equal(score({ m: whole }).status, "ok");
  const narrow = model((x) => { x.predictors[2].max = 35; });
  blocked({ m: narrow }, "PREDICTOR_INVALID");
});

test("case 22: a population the model does not support is blocked", () => {
  const m = model({ eligibility: [{ field: "glycemia", allowed: ["t2d"], text: "Synthetic rule: T2D only." }] });
  for (const glycemia of ["prediabetes", "lab", "not_established", "unknown"]) blocked({ m, input: { ...INPUTS.I, glycemia } }, "NOT_ELIGIBLE");
  assert.equal(score({ m, input: { ...INPUTS.I, glycemia: "t2d" } }).status, "ok");
  assert.equal(score({ m: model({ eligibility: [] }) }).status, "ok");
});

test("out-of-scope and unresolved cases are blocked with the staging reason", () => {
  blocked({ input: { ...INPUTS.I, adult: "no" } }, "NOT_ADULT");
  blocked({ input: { ...INPUTS.I, adult: "unknown" } }, "ADULT_UNKNOWN");
  blocked({ input: { ...INPUTS.I, bmi: 29.9 } }, "BMI_BELOW_30");
  blocked({ input: { ...INPUTS.I, lipids: "unknown" } }, "STAGE_NOT_EXACT");
});

test("case 16: a baseline cutoff that has not been confirmed blocks the score", () => {
  blocked({ cutoffConfirmed: false }, "CUTOFF_NOT_CONFIRMED");
  const r = scoreEquation({ equation: eq02, model: ref.model, values: VALUES, staging: stageCase(INPUTS.I), input: INPUTS.I });
  assert.ok(codes(r).includes("CUTOFF_NOT_CONFIRMED"));
});

test("a result that is not a finite number is blocked", () => {
  blocked({ m: model((x) => { x.terms[0].coefficient = 1e308; }) }, "NUMERICAL_FAILURE");
});

// ---- model files ----

test("model files with a missing or invalid field are rejected and never scored", () => {
  const drop = (key) => (m) => { delete m[key]; };
  const set = (key, value) => (m) => { m[key] = value; };
  const release = (over) => (m) => { m.release = { ...m.release, ...over }; };
  const predictor = (i, over) => (m) => { Object.assign(m.predictors[i], over); };
  const factor = (i, over) => (m) => { Object.assign(m.terms[i].factors[0], over); };
  const cases = {
    ...Object.fromEntries(Object.keys(ref.model).map((key) => [`no ${key}`, drop(key)])),
    "another equation": set("equationId", "EQ01"),
    "sensitivity architecture": set("architecture", "AMENDED_ALT_B"),
    "original architecture": set("architecture", "ORIGINAL"),
    "empty version": set("scientificVersion", ""),
    "short hash": set("sourceSha256", "0".repeat(63)),
    "hash that is not hex": set("sourceSha256", "g".repeat(64)),
    "old approval booleans": set("release", { publicApproval: true, parityVerified: true }),
    "empty approval record": release({ approvalRecord: "" }),
    "no approval record": release({ approvalRecord: undefined }),
    "approval record true": release({ approvalRecord: true }),
    "no approval date": release({ approvedOn: undefined }),
    "wrong date format": release({ approvedOn: "01/02/2000" }),
    "empty parity fixture": release({ parityFixture: "" }),
    "parity fixture true": release({ parityFixture: true }),
    "wrong coefficient scale": set("coefficientScale", "odds"),
    "unknown shrinkage": set("shrinkage", "apply"),
    "intercept null": set("intercept", null),
    "intercept text": set("intercept", "0.8"),
    "intercept NaN": set("intercept", NaN),
    "eligibility not a list": set("eligibility", {}),
    "eligibility without field": set("eligibility", [{ allowed: ["yes"], text: "x" }]),
    "eligibility without allowed values": set("eligibility", [{ field: "adult", text: "x" }]),
    "predictors not a list": set("predictors", {}),
    "no terms": set("terms", []),
    "predictor without name": predictor(0, { name: undefined }),
    "predictor without unit": predictor(0, { unit: undefined }),
    "predictor without min": predictor(0, { min: undefined }),
    "predictor without max": predictor(0, { max: undefined }),
    "predictor min above max": predictor(0, { min: 300 }),
    "unknown predictor type": predictor(0, { type: "text" }),
    "predictor without pipeline": predictor(0, { pipeline: undefined }),
    "unknown pipeline step": predictor(0, { pipeline: [{ op: "log" }] }),
    "winsorize without upper bound": predictor(0, { pipeline: [{ op: "winsorize", lower: 20 }] }),
    "winsorize bounds reversed": predictor(0, { pipeline: [{ op: "winsorize", lower: 90, upper: 20 }] }),
    "standardize without center": predictor(0, { pipeline: [{ op: "standardize", scale: 2 }] }),
    "standardize with zero scale": predictor(0, { pipeline: [{ op: "standardize", center: 1, scale: 0 }] }),
    "unknown derived source": predictor(2, { derivedFrom: "stage_lin" }),
    "reference not among levels": predictor(3, { reference: "z" }),
    "categorical without levels": predictor(3, { levels: undefined }),
    "duplicate predictor": (m) => { m.predictors.push(structuredClone(m.predictors[0])); },
    "term without coefficient": (m) => { delete m.terms[0].coefficient; },
    "term coefficient text": (m) => { m.terms[0].coefficient = "-0.031"; },
    "term without factors": (m) => { m.terms[0].factors = []; },
    "undeclared linear predictor": factor(0, { predictor: "ldl" }),
    "undeclared spline predictor": factor(1, { predictor: "ldl" }),
    "undeclared categorical predictor": factor(4, { predictor: "procedure" }),
    "undeclared level": factor(4, { level: "z" }),
    "linear use of a categorical": factor(0, { predictor: "group" }),
    "unknown factor": factor(0, { kind: "log" }),
    "unknown stage": factor(6, { level: "V" }),
    "knots out of order": factor(1, { knots: [42, 28, 71] }),
    "two knots": factor(1, { knots: [28, 42] }),
    "spline index out of range": factor(1, { index: 1 }),
    "spline normalization not stated": factor(1, { normalized: undefined }),
  };
  const accepted = [], threw = [];
  for (const [name, change] of Object.entries(cases)) {
    const m = model(change);
    let problems;
    try { problems = validateModel(eq02, m); } catch (e) { threw.push(`${name}: ${e.message}`); continue; }
    if (!problems.length) { accepted.push(name); continue; }
    assert.ok(problems.every((p) => typeof p === "string" && p), name);
    const r = score({ m });
    assert.equal(r.status, "unavailable", name);
    assert.ok(codes(r).every((c) => c === "MODEL_NOT_USABLE"), `${name}: ${codes(r)}`);
    noProbability(r);
  }
  assert.deepEqual({ accepted, threw }, { accepted: [], threw: [] });
});

test("EQ16 needs exactly its 11 terms", () => {
  const eq16 = getEquation("EQ16");
  const m = model({ equationId: "EQ16" });
  assert.equal(m.terms.length, 11);
  assert.deepEqual(validateModel(eq16, m), []);
  assert.ok(validateModel(eq16, { ...m, terms: m.terms.slice(0, 10) }).length > 0);
  assert.ok(validateModel(eq16, { ...m, terms: [...m.terms, { name: "extra", coefficient: 0.1, factors: [{ kind: "linear", predictor: "x1" }] }] }).length > 0);
});

test("EQ17 rejects a former-smoking predictor", () => {
  const eq17 = getEquation("EQ17");
  const smoking = (name) => model((m) => {
    m.equationId = "EQ17";
    m.predictors.push({ name, label: "Smoking", type: "categorical", reference: "no", levels: [{ value: "no", label: "No" }, { value: "yes", label: "Yes" }] });
    m.terms.push({ name, coefficient: 0.1, factors: [{ kind: "level", predictor: name, level: "yes" }] });
  });
  assert.deepEqual(validateModel(eq17, smoking("current_smoking")), []);
  assert.ok(validateModel(eq17, smoking("former_smoking")).some((p) => p.includes("former_smoking")));
});

test("case 20: with no approved models, no equation returns a number", () => {
  assert.deepEqual(Object.keys(APPROVED_MODELS), []);
  const numbers = (x) => (typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(numbers) : []);
  for (const equation of EQUATIONS) {
    for (const input of Object.values(INPUTS)) {
      const r = scoreEquation({ equation, model: APPROVED_MODELS[equation.id], values: VALUES, staging: stageCase(input), input, cutoffConfirmed: true });
      assert.deepEqual([r.status, codes(r)], ["unavailable", ["MODEL_NOT_SUPPLIED"]], equation.id);
      noProbability(r);
      assert.deepEqual(numbers(r), [], equation.id);
      assert.ok(!r.reasons.some((x) => /\d\s*%/.test(x.text)), equation.id);
    }
  }
});
