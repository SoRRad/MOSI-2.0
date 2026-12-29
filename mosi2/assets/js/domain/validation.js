import { bmiFromMetric, bmiFromUs, parseDecimal } from "./units.js";
import { DIALYSIS_WINDOW_DAYS, RECOVERY_MIN_DAYS } from "./evidence.js";
import { QUESTIONS, isVisible } from "../app/schema.js";

/** @returns {{value:number}|{error:string}|{blank:true}} */
export function checkNumber(field, raw) {
  const value = parseDecimal(raw);
  if (value === null) return { blank: true };
  if (Number.isNaN(value)) return { error: "Enter a plain number, using a period for decimals." };
  if (field.integer && !Number.isInteger(value)) return { error: "Enter a whole number." };
  if (value < field.min || value > field.max) return { error: `Enter a value from ${field.min} to ${field.max} ${field.unit}.` };
  return { value };
}

function contradictions(input) {
  const found = [];
  const add = (field, message) => found.push({ field, message });
  const { dialysisDays: days, dialysisRecency: recency } = input;
  if (days !== undefined && recency === "within" && days > DIALYSIS_WINDOW_DAYS) {
    add("dialysisDays", `This does not match “${DIALYSIS_WINDOW_DAYS} days or less”. Correct one of them.`);
  }
  if (days !== undefined && recency === "beyond" && days <= DIALYSIS_WINDOW_DAYS) {
    add("dialysisDays", `This does not match “more than ${DIALYSIS_WINDOW_DAYS} days”. Correct one of them.`);
  }
  if (input.recovery === "met" && days !== undefined && days > DIALYSIS_WINDOW_DAYS && days < RECOVERY_MIN_DAYS) {
    add("recovery", `The criterion cannot be met in ${days} days. It needs at least ${RECOVERY_MIN_DAYS} days after the last dialysis.`);
  }
  if (input.recovery === "met" && input.egfr === "below15") {
    add("recovery", "Sustained recovery conflicts with persistent eGFR below 15. Correct one of them.");
  }
  return found;
}

/**
 * Turns raw form answers into a staging case. Hidden questions are ignored.
 * `missing` lists required questions without an answer; none is assumed to be "no".
 */
export function buildCase(raw) {
  const errors = [];
  const missing = [];
  const input = {};
  for (const q of QUESTIONS) {
    if (!isVisible(q, raw)) continue;
    if (q.type !== "number") {
      if (q.options.some((o) => o.value === raw[q.id])) input[q.id] = raw[q.id];
      else if (raw[q.id]) errors.push({ field: q.id, message: "Choose one of the listed answers." });
      else if (!q.optional) missing.push(q.id);
      continue;
    }
    const { value, error } = checkNumber(q, raw[q.id]);
    if (error) errors.push({ field: q.id, message: error });
    else if (value !== undefined) input[q.id] = value;
    else if (!q.optional) missing.push(q.id);
  }
  const has = (...ids) => ids.every((id) => input[id] !== undefined);
  if (input.bmiMethod === "direct" && has("bmiDirect")) input.bmi = input.bmiDirect;
  if (input.bmiMethod === "metric" && has("weightKg", "heightCm")) input.bmi = bmiFromMetric(input.weightKg, input.heightCm);
  if (input.bmiMethod === "us" && has("weightLb", "heightFt", "heightIn")) input.bmi = bmiFromUs(input.weightLb, input.heightFt, input.heightIn);
  return { input, errors: [...errors, ...contradictions(input)], missing };
}

/** Values for a model's own predictors. Blanks stay null so the engine can report them. */
export function buildPredictors(model, raw) {
  const errors = [];
  const values = {};
  for (const p of model?.predictors ?? []) {
    if (p.derivedFrom) continue;
    const text = raw[p.name];
    if (p.type === "categorical") { values[p.name] = text || null; continue; }
    const { value, error } = checkNumber(p, text);
    values[p.name] = value ?? null;
    if (error) errors.push({ field: p.name, message: error });
  }
  return { values, errors };
}
