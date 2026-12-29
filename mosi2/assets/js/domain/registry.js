/**
 * The 17 MOSI 2.0 equations. Endpoints and policies only: a numerical model is
 * attached from models/approved-models.js after release approval and parity.
 */
const twl = (pct, months) => ({
  kind: "TWL", months,
  label: `At least ${pct}% total weight loss at ${months} months`,
  sentence: `reaching at least ${pct}% total weight loss at ${months} months`,
});

const EQ = (id, modality, endpoint, tier, extra = {}) =>
  Object.freeze({ id, modality, endpoint: Object.freeze(endpoint), tier, sbpFallback: null, note: "", ...extra });

/** The only accepted standalone SBP substitution, in mmHg. */
export const SBP_FALLBACK = 126;
const surgicalTier1 = { sbpFallback: SBP_FALLBACK };

export const EQUATIONS = Object.freeze([
  EQ("EQ01", "surgery", twl(20, 12), "Tier 2"),
  EQ("EQ02", "surgery", twl(20, 12), "Tier 1", surgicalTier1),
  EQ("EQ03", "surgery", twl(20, 24), "Tier 2"),
  EQ("EQ04", "surgery", twl(20, 24), "Tier 1", surgicalTier1),
  EQ("EQ05", "surgery", twl(20, 36), "Tier 2"),
  EQ("EQ06", "surgery", twl(20, 36), "Tier 1", surgicalTier1),
  EQ("EQ07", "surgery", {
    kind: "T2D_REMISSION", months: 12,
    label: "Type 2 diabetes remission at 12 months (180 days medication-free)",
    sentence: "type 2 diabetes remission at 12 months, defined as 180 days medication-free",
  }, null),
  EQ("EQ08", "surgery", {
    kind: "T2D_REMISSION", months: 12,
    label: "Type 2 diabetes remission at 12 months (90-day sensitivity definition)",
    sentence: "type 2 diabetes remission at 12 months, under the 90-day sensitivity definition",
  }, null),
  EQ("EQ09", "surgery", {
    kind: "BP_REMISSION", months: 12,
    label: "Blood-pressure remission at 12 months", sentence: "blood-pressure remission at 12 months",
  }, null),
  EQ("EQ10", "medication", twl(10, 12), "Tier 2"),
  EQ("EQ11", "medication", twl(10, 12), "Tier 1"),
  EQ("EQ12", "medication", twl(5, 12), null),
  EQ("EQ13", "medication", twl(15, 12), null),
  EQ("EQ14", "medication", twl(10, 24), "Tier 2"),
  EQ("EQ15", "medication", twl(10, 24), "Tier 1"),
  EQ("EQ16", "medication", {
    kind: "DIABETES_CONTROL", months: 12,
    label: "Diabetes control at 12 months", sentence: "diabetes control at 12 months",
  }, null, { note: "Reduced-core model. Not remission and not HbA1c change." }),
  EQ("EQ17", "medication", {
    kind: "BP_REMISSION", months: 12,
    label: "Blood-pressure remission at 12 months", sentence: "blood-pressure remission at 12 months",
  }, null, { forbiddenPredictors: Object.freeze(["former_smoking"]) }),
]);

export const getEquation = (id) => EQUATIONS.find((e) => e.id === id) ?? null;
export const equationsFor = (modality) => EQUATIONS.filter((e) => e.modality === modality);
export const equationName = (e) => `${e.endpoint.label}${e.tier ? `, ${e.tier}` : ""} (${e.id})`;
