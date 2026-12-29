import { INVALID, bmiFromMetric, bmiFromUs, isNumber, parseDecimal } from "./units.js";
import { DIALYSIS_WINDOW_DAYS, RECOVERY_MIN_DAYS } from "./evidence.js";
import { QUESTIONS, isVisible } from "../app/schema.js";

/**
 * Reads one number field. The three states are never merged:
 *   missing  left blank
 *   invalid  unreadable, not a whole number where one is needed, or outside the accepted range
 *   valid    a finite number in the field's unit
 * @returns {{state:"missing"}|{state:"invalid", message:string}|{state:"valid", value:number}}
 */
export function readNumber(field, raw) {
  const invalid = (message) => ({ state: "invalid", message });
  const value = parseDecimal(raw);
  if (value === null) return { state: "missing" };
  if (!isNumber(value)) return invalid("Enter one plain number without units, using a period for decimals.");
  if (field.integer && !Number.isInteger(value)) return invalid("Enter a whole number.");
  if (value < field.min || value > field.max) return invalid(`Enter a value from ${field.min} to ${field.max} ${field.unit}.`);
  return { state: "valid", value };
}

/**
 * Checks answers that did not come through the form. A missing answer is allowed here and stays open;
 * anything that is present must be a listed option or a number in range, and must not contradict another answer.
 */
export function inputProblem(input) {
  for (const q of QUESTIONS) {
    const value = input[q.id];
    if (value === undefined || value === null || q.role === "display") continue;
    const ok = q.type === "number" ? isNumber(value) && readNumber(q, value).state === "valid" : q.options.some((o) => o.value === value);
    if (!ok) return `${q.testName ?? q.short ?? q.label} is not a usable answer, so no stage is given.`;
  }
  return contradictions(input)[0]?.message ?? null;
}

function contradictions(input) {
  const found = [];
  const add = (field, message) => found.push({ field, message });
  const { dialysisDays: days, dialysisRecency: recency } = input;
  if (isNumber(days) && recency === "within" && days > DIALYSIS_WINDOW_DAYS) {
    add("dialysisDays", `This does not match “${DIALYSIS_WINDOW_DAYS} days or less”. Correct one of them.`);
  }
  if (isNumber(days) && recency === "beyond" && days <= DIALYSIS_WINDOW_DAYS) {
    add("dialysisDays", `This does not match “more than ${DIALYSIS_WINDOW_DAYS} days”. Correct one of them.`);
  }
  if (input.recovery === "met" && isNumber(days) && days > DIALYSIS_WINDOW_DAYS && days < RECOVERY_MIN_DAYS) {
    add("recovery", `The criterion cannot be met in ${days} days. It needs at least ${RECOVERY_MIN_DAYS} days after the last dialysis.`);
  }
  if (input.recovery === "met" && input.egfr === "below15") {
    add("recovery", "Sustained recovery conflicts with persistent eGFR below 15. Correct one of them.");
  }
  return found;
}

const BMI_FROM = {
  direct: [["bmiDirect"], (bmi) => bmi],
  metric: [["weightKg", "heightCm"], bmiFromMetric],
  us: [["weightLb", "heightFt", "heightIn"], bmiFromUs],
};

/**
 * Turns raw form answers into a staging case. Hidden questions are ignored.
 * `missing` lists required questions without an answer; none is assumed to be "no".
 * A number that cannot be used stays in `input` as INVALID, so staging refuses it as well.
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
    const entry = readNumber(q, raw[q.id]);
    if (entry.state === "invalid") {
      errors.push({ field: q.id, message: entry.message });
      input[q.id] = INVALID;
    } else if (entry.state === "valid") input[q.id] = entry.value;
    else if (!q.optional) missing.push(q.id);
  }
  const [parts, toBmi] = BMI_FROM[input.bmiMethod] ?? [[]];
  const entered = parts.map((id) => input[id]);
  if (entered.includes(INVALID)) input.bmi = INVALID;
  else if (parts.length && entered.every(isNumber)) input.bmi = toBmi(...entered);
  const { min, max } = QUESTIONS.find((q) => q.id === "bmiDirect");
  if (isNumber(input.bmi) && (input.bmi < min || input.bmi > max) && !errors.length) {
    errors.push({ field: parts.at(-1), message: `This height and weight give a BMI outside ${min} to ${max}. Check both.` });
  }
  return { input, errors: [...errors, ...contradictions(input)], missing };
}

/** Values for a model's own predictors: null when missing, INVALID when unusable. The engine treats them differently. */
export function buildPredictors(model, raw) {
  const errors = [];
  const values = {};
  for (const p of model?.predictors ?? []) {
    if (p.derivedFrom) continue;
    const text = raw[p.name];
    if (p.type === "categorical") { values[p.name] = text || null; continue; }
    const entry = readNumber(p, text);
    values[p.name] = { missing: null, invalid: INVALID, valid: entry.value }[entry.state];
    if (entry.state === "invalid") errors.push({ field: p.name, message: entry.message });
  }
  return { values, errors };
}
