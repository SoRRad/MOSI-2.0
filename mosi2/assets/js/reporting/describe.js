/** Plain-language wording shared by the results panel and the printed summary. */
import { ARCHITECTURE, STAGES, oCategory } from "../domain/staging.js";
import { QUESTIONS } from "../app/schema.js";

export const APP_VERSION = "0.1.0";
export const SCIENTIFIC_VERSION = "MOSI 2.0, amended v2.12";
export const VERSION_LINE = `App ${APP_VERSION}. Staging rules: ${SCIENTIFIC_VERSION}, architecture ${ARCHITECTURE}.`;

export const join = (items, word = "or") => (items.length < 2 ? items.join("")
  : `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`);

export function stageHeadline(s) {
  if (s.status === "exact") return `Stage ${s.stages[0]}`;
  if (s.status === "possible") return `Stage ${join(s.stages)}`;
  return s.status === "out_of_scope" ? "Outside scope" : "Stage not determined";
}

const M_RANGE = { 1: "30 to under 35", 2: "35 to under 40", 3: "40 to under 45", 4: "45 to under 50", 5: "50 or above" };

/** Rounds down so that a displayed BMI never appears to be in the next class. */
export const displayBmi = (bmi) => (Math.floor(bmi * 100 + 1e-9) / 100).toFixed(2);

export function components(s) {
  const categories = [...new Set(Array.from({ length: s.o.max - s.o.min + 1 }, (_, i) => `O${oCategory(s.o.min + i)}`))];
  const count = s.o.min === s.o.max ? `${s.o.min}` : `${s.o.min} to ${s.o.max}`;
  return [
    { code: `M${s.m}`, name: "BMI class", detail: `BMI ${displayBmi(s.bmi)} kg/m², class range ${M_RANGE[s.m]}` },
    { code: join(categories), name: "Cardiometabolic burden", detail: `${count} of 4 conditions` },
    { code: join(s.si.tiers.map((t) => `Si${t}`)), name: "Systemic impairment",
      detail: s.si.tiers.length === 1 ? "Settled by the evidence entered" : "Not settled by the evidence entered" },
  ];
}

/** The rule that produced an exact stage. */
export function ruleText(s) {
  if (s.status !== "exact") {
    const last = STAGES.indexOf(s.stages.at(-1)) === 3 ? " Stage IV is one possibility, not a default." : "";
    return `The evidence is consistent with ${s.stages.length} stages. This is a set of possibilities, not a confidence interval.${last}`;
  }
  const tier = s.si.tiers.length === 1 ? s.si.tiers[0] : null;
  switch (s.stages[0]) {
    case "IV": return "Si3 evidence assigns Stage IV whatever the BMI or O count.";
    case "III":
      if (tier === 2) return "Si2 evidence assigns Stage III.";
      if (tier === 1) return `Si1 evidence with ${join([s.bmi >= 45 && "BMI of 45 or above", s.o.min >= 3 && "three or more conditions"].filter(Boolean), "and")} assigns Stage III.`;
      return "Every remaining Si tier leads to Stage III.";
    case "I": return "Si0, BMI under 40 and no more than one condition assign Stage I.";
    default: return "The case does not meet the rules for Stage IV, III or I, so it is Stage II.";
  }
}

const O_GAP = "One or more cardiometabolic conditions are unknown or conflicting.";
const hasOGap = (s) => s.o.max > s.o.min;
const RECORDED = { transplant: "TX_NOT_ESTABLISHED", dialysis: "DIALYSIS_NOT_ESTABLISHED" };

/** Reasons that explain this result. Open routes are listed only when they leave the Si tier open. */
export function drivers(s) {
  const settled = s.si.tiers.length === 1;
  const routes = s.si.routes.filter((r) => (r.tiers.length > 1
    ? !settled
    : r.tiers[0] > 0 || (r.id in RECORDED && r.code !== RECORDED[r.id])));
  const reasons = routes.map((r) => r.text);
  if (hasOGap(s) && s.status === "possible") reasons.unshift(O_GAP);
  return reasons.length ? reasons : [s.si.routes[0].text];
}

/** Evidence gaps for the printed summary, with their effect on the result. */
export function unresolved(s) {
  if (s.status === "out_of_scope") return { note: "Not assessed, because the case is outside scope.", items: [] };
  if (s.status === "scope_unresolved") return { note: "", items: [s.text] };
  const settled = s.si.tiers.length === 1;
  const items = [
    ...(hasOGap(s) ? [O_GAP] : []),
    ...s.si.routes.filter((r) => r.tiers.length > 1)
      .map((r) => (settled && s.status !== "exact" ? `${r.text} This does not change the Si tier.` : r.text)),
  ];
  if (!items.length) return { note: "None.", items };
  return { note: s.status === "exact" ? "These gaps do not change the stage." : "", items };
}

/** Predictor values used by a scored equation, including any substitution. */
export const predictorValues = (model, values, score) => (model?.predictors ?? []).map((p) => {
  const used = score?.substitutions?.find((x) => x.predictor === p.name);
  const value = values[p.name];
  const shown = value === null ? "Not observed"
    : p.type === "categorical" ? p.levels.find((l) => l.value === value).label : `${value} ${p.unit}`;
  return { label: p.label, value: used ? `Not observed; ${used.value} ${used.unit} used` : shown };
});

/** Entered values as label and display text, visible questions only. */
export const enteredValues = (input) => QUESTIONS.filter((q) => q.id in input && q.id !== "bmiMethod").map((q) => ({
  section: q.section, label: q.label,
  value: q.type === "choice" ? q.options.find((o) => o.value === input[q.id]).label : `${input[q.id]} ${q.unit}`,
}));

export const formatProbability = (p) => (p < 0.001 ? "<0.1%" : p > 0.999 ? ">99.9%" : `${(p * 100).toFixed(1)}%`);
