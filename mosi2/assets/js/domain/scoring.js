/**
 * Probability engine for approved model files. Contains no coefficients.
 *
 * Model file contract (docs/mosi2/MODEL_UPDATE.md):
 *   predictors[].pipeline  ordered operations on the raw value: winsorize, standardize
 *   terms[].factors        columns multiplied together, then by the coefficient
 */
import { ARCHITECTURE, STAGES } from "./staging.js";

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

/** Structural and release checks. Returns a list of problems; empty means usable. */
export function validateModel(equation, model) {
  const problems = [];
  const need = (ok, text) => { if (!ok) problems.push(text); };
  if (!model || typeof model !== "object") return ["No model file."];
  need(model.equationId === equation.id, "The model file belongs to another equation.");
  need(model.architecture === ARCHITECTURE, "The model file uses another staging architecture.");
  need(Boolean(model.scientificVersion), "The scientific version is missing.");
  need(/^[0-9a-f]{64}$/.test(model.sourceSha256 ?? ""), "The source hash is missing.");
  need(model.release?.publicApproval === true, "Public release is not approved.");
  need(model.release?.parityVerified === true, "Numerical parity is not verified.");
  need(model.coefficientScale === "logit", "The coefficient scale must be logit.");
  need(model.shrinkage === "incorporated" || model.shrinkage === "none", "The shrinkage status must be declared.");
  need(finite(model.intercept), "The intercept is missing.");
  const predictors = new Map((model.predictors ?? []).map((p) => [p.name, p]));
  need(predictors.size > 0 && predictors.size === model.predictors.length, "Predictors are missing or duplicated.");
  for (const p of predictors.values()) {
    need(!equation.forbiddenPredictors?.includes(p.name), `Predictor ${p.name} is not part of ${equation.id}.`);
    if (p.type === "continuous") {
      need(Array.isArray(p.pipeline) && p.pipeline.every((s) =>
        (s.op === "winsorize" && finite(s.lower) && finite(s.upper) && s.lower <= s.upper)
        || (s.op === "standardize" && finite(s.center) && finite(s.scale) && s.scale !== 0)), `The pipeline for ${p.name} is invalid.`);
    } else {
      need(p.type === "categorical" && p.levels?.length > 1 && p.levels.some((l) => l.value === p.reference),
        `The levels for ${p.name} are invalid.`);
    }
  }
  need(Array.isArray(model.terms) && model.terms.length > 0, "Terms are missing.");
  for (const t of model.terms ?? []) {
    need(finite(t.coefficient) && t.factors?.length > 0, `Term ${t.name} is invalid.`);
    for (const f of t.factors ?? []) {
      if (f.kind === "stage") { need(STAGES.includes(f.level), `Term ${t.name} has an unknown stage.`); continue; }
      const p = predictors.get(f.predictor);
      need(Boolean(p), `Term ${t.name} uses an undeclared predictor.`);
      if (!p) continue;
      if (f.kind === "level") {
        need(p.type === "categorical" && p.levels.some((l) => l.value === f.level) && f.level !== p.reference, `Term ${t.name} has an invalid level.`);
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
 * @param values raw predictor values by name; null means not observed
 * @param staging result of stageCase
 */
export function scoreEquation(equation, model, values, staging) {
  if (!model) {
    return { status: "unavailable", reasons: [reason("MODEL_NOT_SUPPLIED",
      `${equation.id} has no approved model file in this release, so no probability can be calculated.`)] };
  }
  const problems = validateModel(equation, model);
  if (problems.length) {
    return { status: "unavailable", reasons: problems.map((p) => reason("MODEL_NOT_USABLE", p)) };
  }
  const reasons = [];
  if (staging.status === "out_of_scope" || staging.status === "scope_unresolved") {
    reasons.push(reason(staging.code, staging.text));
  } else if (staging.status !== "exact" && model.terms.some((t) => t.factors.some((f) => f.kind === "stage"))) {
    reasons.push(reason("STAGE_NOT_EXACT", "This equation needs an exact stage, and the evidence leaves more than one possible."));
  }

  const substitutions = [];
  const processed = {};
  for (const p of model.predictors) {
    let value = values[p.name] ?? null;
    if (value === null && p.name === "sbp" && equation.sbpFallback !== null) {
      value = equation.sbpFallback;
      substitutions.push({ predictor: p.name, label: p.label, value, unit: p.unit });
    }
    if (value === null) {
      reasons.push(reason("PREDICTOR_MISSING", `${p.label} is required and was not observed.`, p.name));
    } else if (p.type === "continuous") {
      if (finite(value)) processed[p.name] = applyPipeline(value, p.pipeline);
      else reasons.push(reason("PREDICTOR_INVALID", `${p.label} is not a valid number.`, p.name));
    } else if (p.levels.some((l) => l.value === value)) {
      processed[p.name] = value;
    } else {
      reasons.push(reason("PREDICTOR_INVALID", `${p.label} is not one of the accepted categories.`, p.name));
    }
  }
  if (reasons.length) return { status: "blocked", reasons };

  const column = (f) => {
    if (f.kind === "stage") return staging.stages[0] === f.level ? 1 : 0;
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
