/**
 * Probability engine for approved model files. Contains no coefficients.
 *
 * Model file contract (docs/mosi2/MODEL_UPDATE.md):
 *   predictors[].pipeline  ordered operations on the raw value: winsorize, standardize
 *   terms[].factors        columns multiplied together, then by the coefficient
 *   stage_lin              0, 1, 2, 3 for Stages I to IV, always computed here
 */
import { ARCHITECTURE, STAGES } from "./staging.js";
import { isNumber } from "./units.js";

export function logistic(x) {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

/**
 * Restricted cubic spline, nonlinear column j (0-based, j <= knots.length - 3),
 * truncated-power form. normalized=true divides by (last knot - first knot)^2.
 */
export function rcsColumn(x, knots, j, normalized) {
  const k = knots.length;
  const cube = (u) => (u > 0 ? u * u * u : 0);
  const last = knots[k - 1];
  const prev = knots[k - 2];
  const value = cube(x - knots[j])
    - (cube(x - prev) * (last - knots[j])) / (last - prev)
    + (cube(x - last) * (prev - knots[j])) / (last - prev);
  return normalized ? value / (last - knots[0]) ** 2 : value;
}

function applyPipeline(value, pipeline) {
  return pipeline.reduce((x, step) => (step.op === "winsorize"
    ? Math.min(Math.max(x, step.lower), step.upper)
    : (x - step.center) / step.scale), value);
}

const finite = Number.isFinite;
/** Case values a model may reuse instead of asking for them again. */
const DERIVED = ["bmi", "fib4"];
const usesStage = (f) => f.kind === "stage" || f.kind === "stage_lin";

/** Structural and release checks. Returns a list of problems; empty means usable. */
export function validateModel(equation, model) {
  const problems = [];
  const need = (ok, text) => { if (!ok) problems.push(text); };
  if (!model || typeof model !== "object") return ["No model file."];
  need(model.equationId === equation.id, "The model file belongs to another equation.");
  need(model.architecture === ARCHITECTURE, "The model file uses another staging architecture.");
  need(Boolean(model.scientificVersion), "The scientific version is missing.");
  need(/^[0-9a-f]{64}$/.test(model.sourceSha256 ?? ""), "The source hash is missing.");
  for (const [key, name] of [["approvalRecord", "public-release approval record"], ["approvedOn", "approval date"], ["parityFixture", "independent reference fixture"]]) {
    need(typeof model.release?.[key] === "string" && model.release[key].trim() !== "", `The ${name} is missing.`);
  }
  need(/^\d{4}-\d{2}-\d{2}$/.test(model.release?.approvedOn ?? ""), "The approval date must be written as YYYY-MM-DD.");
  need(model.coefficientScale === "logit", "The coefficient scale must be logit.");
  need(model.shrinkage === "incorporated" || model.shrinkage === "none", "The shrinkage status must be declared.");
  need(finite(model.intercept), "The intercept is missing.");
  need(Array.isArray(model.eligibility) && model.eligibility.every((e) => e.field && Array.isArray(e.allowed) && e.allowed.length > 0 && e.text),
    "The eligible population is not declared.");
  const list = Array.isArray(model.predictors) ? model.predictors : [];
  const predictors = new Map(list.map((p) => [p.name, p]));
  need(predictors.size > 0 && predictors.size === list.length, "Predictors are missing or duplicated.");
  for (const p of predictors.values()) {
    need(!equation.forbiddenPredictors.includes(p.name), `Predictor ${p.name} is not part of ${equation.id}.`);
    need(Boolean(p.label), `Predictor ${p.name} has no label.`);
    if (p.type === "continuous") {
      need(Boolean(p.unit), `Predictor ${p.name} has no unit.`);
      need(finite(p.min) && finite(p.max) && p.min < p.max, `The accepted range for ${p.name} is missing.`);
      need(p.derivedFrom === undefined || DERIVED.includes(p.derivedFrom), `Predictor ${p.name} has an unknown source.`);
      need(Array.isArray(p.pipeline) && p.pipeline.every((s) =>
        (s.op === "winsorize" && finite(s.lower) && finite(s.upper) && s.lower <= s.upper)
        || (s.op === "standardize" && finite(s.center) && finite(s.scale) && s.scale !== 0)), `The pipeline for ${p.name} is invalid.`);
    } else {
      need(p.type === "categorical" && p.levels?.length > 1 && p.levels.some((l) => l.value === p.reference),
        `The levels for ${p.name} are invalid.`);
    }
  }
  const terms = Array.isArray(model.terms) ? model.terms : [];
  need(terms.length > 0, "Terms are missing.");
  need(equation.expectedTerms === null || terms.length === equation.expectedTerms, `${equation.id} must have ${equation.expectedTerms} terms.`);
  for (const t of terms) {
    need(finite(t.coefficient) && t.factors?.length > 0, `Term ${t.name} is invalid.`);
    for (const f of t.factors ?? []) {
      if (f.kind === "stage_lin") continue;
      if (f.kind === "stage") { need(STAGES.includes(f.level), `Term ${t.name} has an unknown stage.`); continue; }
      const p = predictors.get(f.predictor);
      need(Boolean(p), `Term ${t.name} uses an undeclared predictor.`);
      if (!p) continue;
      if (f.kind === "level") {
        need(p.type === "categorical" && Boolean(p.levels?.some((l) => l.value === f.level)) && f.level !== p.reference, `Term ${t.name} has an invalid level.`);
      } else if (f.kind === "rcs") {
        need(p.type === "continuous" && f.knots?.length >= 3 && f.knots.every((k, i) => finite(k) && (i === 0 || k > f.knots[i - 1]))
          && Number.isInteger(f.index) && f.index >= 0 && f.index <= f.knots.length - 3
          && typeof f.normalized === "boolean", `Term ${t.name} has an invalid spline.`);
      } else {
        need(f.kind === "linear" && p.type === "continuous", `Term ${t.name} has an unknown factor.`);
      }
    }
  }
  return problems;
}

const reason = (code, text, field = null) => ({ code, text, field });

/**
 * @param equation registry entry
 * @param model approved model file, or undefined
 * @param values predictor values by name; null means not observed, and only that can use the SBP fallback
 * @param staging result of stageCase
 * @param input validated case answers
 * @param cutoffConfirmed whether the evidence is confirmed for this treatment's baseline
 */
export function scoreEquation({ equation, model, values, staging, input, cutoffConfirmed }) {
  if (!model) {
    return { status: "unavailable", reasons: [reason("MODEL_NOT_SUPPLIED",
      `${equation.id} has no approved model file in this release, so no probability can be calculated.`)] };
  }
  const problems = validateModel(equation, model);
  if (problems.length) return { status: "unavailable", reasons: problems.map((p) => reason("MODEL_NOT_USABLE", p)) };
  if (!staging.stages) return { status: "blocked", reasons: [reason(staging.code, staging.text)] };

  const reasons = [];
  if (cutoffConfirmed !== true) {
    reasons.push(reason("CUTOFF_NOT_CONFIRMED", "Confirm that the evidence above was available before this treatment began.", "cutoff"));
  }
  if (staging.status !== "exact" && model.terms.some((t) => t.factors.some(usesStage))) {
    reasons.push(reason("STAGE_NOT_EXACT", "This equation needs one exact stage, and the evidence leaves more than one possible."));
  }
  for (const e of model.eligibility) {
    if (!e.allowed.includes(input[e.field])) reasons.push(reason("NOT_ELIGIBLE", e.text, e.field));
  }

  const substitutions = [];
  const processed = {};
  for (const p of model.predictors) {
    let value = (p.derivedFrom ? input[p.derivedFrom] : values[p.name]) ?? null;
    if (value === null && p.name === "sbp" && equation.sbpFallback !== null) {
      value = equation.sbpFallback;
      substitutions.push({ predictor: p.name, label: p.label, value, unit: p.unit });
    }
    if (value === null) {
      reasons.push(reason("PREDICTOR_MISSING", `${p.label} is required and was not observed.`, p.name));
    } else if (p.type === "continuous") {
      const valid = isNumber(value) && value >= p.min && value <= p.max && (!p.integer || Number.isInteger(value));
      if (valid) processed[p.name] = applyPipeline(value, p.pipeline);
      else reasons.push(reason("PREDICTOR_INVALID", `${p.label} must be ${p.integer ? "a whole number" : "a number"} from ${p.min} to ${p.max} ${p.unit}.`, p.name));
    } else if (p.levels.some((l) => l.value === value)) {
      processed[p.name] = value;
    } else {
      reasons.push(reason("PREDICTOR_INVALID", `${p.label} is not one of the accepted categories.`, p.name));
    }
  }
  if (reasons.length) return { status: "blocked", reasons };

  const column = (f) => {
    if (f.kind === "stage") return staging.exactStage === f.level ? 1 : 0;
    if (f.kind === "stage_lin") return STAGES.indexOf(staging.exactStage);
    if (f.kind === "level") return processed[f.predictor] === f.level ? 1 : 0;
    if (f.kind === "rcs") return rcsColumn(processed[f.predictor], f.knots, f.index, f.normalized);
    return processed[f.predictor];
  };
  const linearPredictor = model.terms.reduce(
    (sum, t) => sum + t.coefficient * t.factors.reduce((prod, f) => prod * column(f), 1), model.intercept);
  const probability = logistic(linearPredictor);
  if (!finite(linearPredictor) || !finite(probability)) {
    return { status: "blocked", reasons: [reason("NUMERICAL_FAILURE", "The calculation did not produce a finite value.")] };
  }
  return { status: "ok", probability, linearPredictor, substitutions, scientificVersion: model.scientificVersion };
}
