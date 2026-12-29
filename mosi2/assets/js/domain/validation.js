import { bmiFromMetric, bmiFromUs, parseDecimal } from "./units.js";
import { QUESTIONS, isVisible } from "../app/schema.js";

export function checkNumber(field, raw) {
  const value = parseDecimal(raw);
  if (value === null) return { error: `Enter ${field.label}.` };
  if (Number.isNaN(value)) return { error: "Enter a plain number, using a period for decimals." };
  if (field.integer && !Number.isInteger(value)) return { error: "Enter a whole number." };
  if ((field.min != null && value < field.min) || (field.max != null && value > field.max)) {
    return { error: `Enter a value from ${field.min} to ${field.max} ${field.unit}.` };
  }
  return { value };
}

/**
 * Turns raw form values into a staging case. Hidden questions are ignored and
 * unanswered ones are errors; nothing is assumed absent.
 */
export function buildCase(raw) {
  const errors = [];
  const input = {};
  const reject = (q, message) => errors.push({ field: q.id, message });
  for (const q of QUESTIONS) {
    if (!isVisible(q, raw)) continue;
    if (q.type === "choice") {
      if (q.options.some((o) => o.value === raw[q.id])) input[q.id] = raw[q.id];
      else reject(q, "Choose an answer.");
    } else {
      const { value, error } = checkNumber(q, raw[q.id]);
      if (error) reject(q, error);
      else input[q.id] = value;
    }
  }
  if (input.siReviewer === "si0" && input.uacr === "positive") {
    errors.push({ field: "siReviewer", message: "Si0 conflicts with the confirmed positive UACR. Choose the tier the accepted definition gives it." });
  }
  if (input.bmiMethod === "direct") input.bmi = input.bmiDirect;
  if (input.bmiMethod === "metric") input.bmi = bmiFromMetric(input.weightKg, input.heightCm);
  if (input.bmiMethod === "us") input.bmi = bmiFromUs(input.weightLb, input.heightFt, input.heightIn);
  return { input, errors };
}

/** Raw values for a model's predictors; blanks stay null so the engine can report them. */
export function buildPredictors(model, raw) {
  const errors = [];
  const values = {};
  for (const p of model?.predictors ?? []) {
    const text = raw[`p_${p.name}`];
    if (text === undefined || String(text).trim() === "") { values[p.name] = null; continue; }
    if (p.type === "categorical") { values[p.name] = text; continue; }
    const { value, error } = checkNumber(p, text);
    if (error) errors.push({ field: `p_${p.name}`, message: error });
    else values[p.name] = value;
  }
  return { values, errors };
}
