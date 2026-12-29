/** Exact conversion factors (international pound and inch). */
export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;

export const lbToKg = (lb) => lb * KG_PER_LB;
export const inToCm = (inches) => inches * CM_PER_IN;

/**
 * BMI from kilograms and centimetres. Working in cm avoids the rounding error
 * that squaring a height in metres introduces at exact class boundaries
 * (89.6 kg at 160 cm is exactly 35).
 */
export const bmiFromMetric = (kg, cm) => (kg * 10000) / (cm * cm);

export const bmiFromUs = (lb, feet, inches) =>
  bmiFromMetric(lbToKg(lb), inToCm(feet * 12 + inches));

/** Strict decimal parser: returns null for blank, NaN for anything unreadable. */
export function parseDecimal(raw) {
  const text = String(raw ?? "").trim();
  if (text === "") return null;
  return /^(\d+(\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}
