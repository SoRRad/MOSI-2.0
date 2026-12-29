/**
 * The 17 MOSI 2.0 equations. Endpoints and policies only: a numerical model is
 * attached from models/approved-models.js after release approval and parity.
 */
const endpoint = (kind, months, name, phrase) => ({
  kind, months, name, label: `${name} at ${months} months`, sentence: `${phrase} at ${months} months`,
});
const twl = (pct, months) => endpoint("TWL", months, `At least ${pct}% total weight loss`, `reaching at least ${pct}% total weight loss`);
const t2dRemission = (days) => endpoint("T2D_REMISSION", 12,
  `Type 2 diabetes remission, ${days} days without recorded medication orders`,
  `type 2 diabetes remission, defined with ${days} days without recorded medication orders,`);
const bpRemission = endpoint("BP_REMISSION", 12, "Blood-pressure remission", "blood-pressure remission");

const EQ = (id, modality, outcome, tier, extra = {}) => Object.freeze({
  id, modality, endpoint: Object.freeze(outcome), tier,
  sbpFallback: null, expectedTerms: null, forbiddenPredictors: Object.freeze([]), note: "", ...extra,
});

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
  EQ("EQ07", "surgery", t2dRemission(180), null),
  EQ("EQ08", "surgery", t2dRemission(90), null, { note: "Sensitivity definition." }),
  EQ("EQ09", "surgery", bpRemission, null),
  EQ("EQ10", "medication", twl(10, 12), "Tier 2"),
  EQ("EQ11", "medication", twl(10, 12), "Tier 1"),
  EQ("EQ12", "medication", twl(5, 12), null),
  EQ("EQ13", "medication", twl(15, 12), null),
  EQ("EQ14", "medication", twl(10, 24), "Tier 2"),
  EQ("EQ15", "medication", twl(10, 24), "Tier 1"),
  EQ("EQ16", "medication", endpoint("DIABETES_CONTROL", 12, "Diabetes control", "diabetes control"), null,
    { expectedTerms: 11, note: "Reduced model. Not remission and not HbA1c change." }),
  EQ("EQ17", "medication", bpRemission, null, { forbiddenPredictors: Object.freeze(["former_smoking"]) }),
]);

export const getEquation = (id) => EQUATIONS.find((e) => e.id === id) ?? null;
