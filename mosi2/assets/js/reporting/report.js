/**
 * Builds one plain report object from a staged case. The results panel, the printed
 * summary and the copied text are all rendered from it, so they cannot disagree.
 */
import { UNRESOLVED_DIALYSIS } from "../domain/evidence.js";
import { ARCHITECTURE, oCategory } from "../domain/staging.js";
import { INVALID } from "../domain/units.js";
import { QUESTIONS, isVisible, optionLabel, question } from "../app/schema.js";

export const APP_VERSION = "0.2.1";
export const SCIENTIFIC_VERSION = "MOSI 2.0, amended v2.12";
export const VERSION_LINE = `App ${APP_VERSION}. Staging rules: ${SCIENTIFIC_VERSION}, ${ARCHITECTURE}.`;
export const NOTICE = "For research and methodological evaluation only. Not for clinical decision-making, treatment selection, or patient-care use.";

export const join = (items, word = "or") => (items.length < 2 ? items.join("")
  : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`);

/** Rounds down, so a displayed BMI never appears to be in the next class. */
export const displayBmi = (bmi) => (Math.floor(bmi * 100 + 1e-9) / 100).toFixed(2);

export const formatProbability = (p) => (p < 0.001 ? "<0.1%" : p > 0.999 ? ">99.9%" : `${(p * 100).toFixed(1)}%`);

function headline(s) {
  if (s.stages) return `Stage ${join(s.stages)}`;
  return s.status === "out_of_scope" ? "Outside scope" : "Stage not determined";
}

const M_RANGE = { 1: "30 to under 35", 2: "35 to under 40", 3: "40 to under 45", 4: "45 to under 50", 5: "50 or above" };
const SI_NAMES = ["No qualifying organ injury documented", "Diabetic kidney, eye or nerve disease", "Major organ disease", "Current organ failure"];

function chips(s) {
  const counts = Array.from({ length: s.o.max - s.o.min + 1 }, (_, i) => s.o.min + i);
  return [
    { code: `M${s.m}`, name: "Body mass index", short: `BMI ${displayBmi(s.bmi)}`, detail: `${displayBmi(s.bmi)} kg/m². M${s.m} is ${M_RANGE[s.m]}.` },
    { code: join([...new Set(counts.map((c) => `O${oCategory(c)}`))]), name: "Metabolic conditions", short: `${counts.length > 1 ? `${s.o.min} to ${s.o.max}` : s.o.min} of 4 conditions`,
      detail: `${counts.length > 1 ? `${s.o.min} to ${s.o.max}` : s.o.min} of 4 conditions.` },
    { code: join(s.si.tiers.map((t) => `Si${t}`)), name: "Organ injury", short: "Organ injury",
      detail: s.si.tiers.length === 1 ? `${SI_NAMES[s.si.tiers[0]]}.` : "Not settled by the entered evidence." },
  ];
}

const plural = (n, one, many) => (n === 1 ? one : many);

/** Unresolved past maintenance dialysis keeps Stage III and IV open. */
const dialysisDecides = (s) => s.stages.join() === "III,IV" && s.trace.some((r) => r.text === UNRESOLVED_DIALYSIS);

function rule(s) {
  if (dialysisDecides(s)) return `Stage III or IV — ${UNRESOLVED_DIALYSIS[0].toLowerCase()}${UNRESOLVED_DIALYSIS.slice(1)}`;
  if (s.status === "possible") return "The entered evidence fits more than one stage. These are possibilities worked out by this tool, not a statistical range.";
  const [stage] = s.stages;
  const { tiers } = s.si;
  if (stage === "IV") return "Si3 always gives Stage IV.";
  if (stage === "III") {
    if (tiers.every((t) => t === 2)) return "Si2 gives Stage III.";
    const why = join([s.bmi >= 45 && "BMI of 45 or above", s.o.min >= 3 && "three or more metabolic conditions"].filter(Boolean), "and");
    if (tiers.every((t) => t === 1)) return `Si1 with ${why} gives Stage III.`;
    return "Every tier still possible gives Stage III.";
  }
  if (stage === "I") return "Si0, BMI under 40 and no more than one metabolic condition give Stage I.";
  return "The case does not meet the rules for Stage IV, III or I, so it is Stage II.";
}

/** Trace entries that decided the result: those that set the tier, or that keep the stage open. */
function reasons(s) {
  if (s.status === "possible") {
    return s.trace.filter((r) => r.state === "unresolved" && s.deciding.includes(r.field) && !(dialysisDecides(s) && r.text === UNRESOLVED_DIALYSIS))
      .map((r) => r.text);
  }
  const top = s.si.tiers.at(-1);
  if (s.si.tiers.length > 1) return [];
  return top === 0 ? [`${SI_NAMES[0]}.`] : s.trace.filter((r) => r.state === "met" && r.tiers?.join() === String(top)).map((r) => r.text);
}

/** Entered evidence that a reader might expect to count, but that does not raise the tier. */
const NOTED = {
  glycemia: (r) => r.supplied === "t1d",
  uacr: (r) => r.state === "not_applicable" && r.supplied !== null,
  dialysis: (r) => r.supplied === "nonqualifying" || r.supplied === "maintenance",
  transplant: (r) => r.supplied !== null && r.supplied !== "none",
};
const noted = (s) => s.trace.filter((r) => (r.tiers === null || r.tiers.join() === "0") && NOTED[r.route]?.(r)).map((r) => r.text);

/** Open evidence that is not what keeps the stage from being exact. */
const otherGaps = (s) => s.trace.filter((r) => r.state === "unresolved" && !s.deciding.includes(r.field)).map((r) => r.text);

const missingTests = (s) => s.trace.filter((r) => r.state === "not_measured").map((r) => question(r.route).testName);
function notMeasured(s) {
  const tests = missingTests(s);
  return tests.length ? `${join(tests, "and")} evidence not entered. This does not raise the stage, and it is not proof of normal results.` : "";
}

const LABELS = { egfr: "Persistent low eGFR", uacr: "UACR", transplant: "Transplant" };
const STATE_NAMES = { met: "Criterion met", not_established: "Not established", not_measured: "Not measured", unresolved: "Unresolved", not_applicable: "Does not apply" };

const evidenceRows = (s) => s.trace.map((r) => ({
  label: LABELS[r.route] ?? question(r.route).label,
  criterion: r.criterion,
  finding: STATE_NAMES[r.state],
  tier: r.tiers === null ? (r.state === "met" ? "O +1" : r.state === "unresolved" ? "O +0 or +1" : "–")
    : r.state === "not_measured" || r.state === "not_applicable" ? "–" : join(r.tiers.map((t) => `Si${t}`)),
}));

/** Entered answers in words, visible questions only. */
export const enteredValues = (input) => QUESTIONS
  .filter((q) => q.id !== "bmiMethod" && !(q.id === "organReview" && input.organReview === "enter") && isVisible(q, input) && (input[q.id] !== undefined || q.optional) && (q.id !== "dialysisDays" || input[q.id] !== undefined))
  .map((q) => ({
    label: q.list ? `Documented: ${join(q.list.map((x) => x.replace(/^[DCO]/, (c) => c.toLowerCase())))}` : q.label,
    value: input[q.id] === undefined ? "Not measured or not entered" : input[q.id] === INVALID ? "Entry cannot be used" : q.type === "number" ? `${input[q.id]} ${q.unit}` : optionLabel(q.id, input[q.id]),
  }));

function prediction({ equation, model, values, score, input }) {
  return {
    probability: score.status === "ok" ? formatProbability(score.probability) : null,
    sentence: `Estimated probability of ${equation.endpoint.sentence}.`,
    problem: score.status === "unavailable" ? "Not available" : "Not calculated",
    reasons: score.status === "ok" ? [] : score.reasons.map((r) => r.text),
    substitutions: (score.substitutions ?? []).map((x) => `${x.label} was not observed. The accepted fallback of ${x.value} ${x.unit} was used.`),
    facts: [["Treatment", equation.modality === "surgery" ? "Surgery" : "Medication"], ["Outcome", equation.endpoint.label],
      ...(equation.tier ? [["Input tier", equation.tier]] : []), ["Equation", equation.id], ["Model version", model.scientificVersion]],
    inputs: model.predictors.map((p) => {
      const used = score.substitutions?.find((x) => x.predictor === p.name);
      const value = p.derivedFrom ? input[p.derivedFrom] : values[p.name];
      const shown = value === INVALID ? "Entry cannot be used" : value == null ? "Not observed" : p.type === "categorical" ? p.levels.find((l) => l.value === value)?.label : `${value} ${p.unit}`;
      return { label: p.label, value: used ? `Not observed; ${used.value} ${used.unit} used` : shown };
    }),
    caution: "This is a research estimate for a yes-or-no outcome in the study population. It is not expected weight loss, a treatment recommendation, or a way to compare surgery with medication.",
  };
}

export function buildReport({ input, staging: s, example = "", scored = null }) {
  const staged = Boolean(s.stages);
  return {
    headline: headline(s),
    basis: s.status === "exact" ? "Based on entered evidence" : s.status === "possible" ? "Possible stages, based on entered evidence" : "",
    message: s.text ?? "",
    stages: s.stages ?? [],
    chips: staged ? chips(s) : [],
    rule: staged ? rule(s) : "",
    reasons: staged ? reasons(s) : [],
    settle: staged ? s.settle.map((id) => ({ id, label: question(id).short ?? question(id).label })) : [],
    cannotNarrow: s.status === "possible" && s.settle.length === 0
      ? "Your answers to these questions are already definite, so the stage cannot be narrowed further." : "",
    noted: staged ? noted(s) : [],
    gapsTitle: s.status === "possible" ? "Other open evidence" : "Open evidence that does not change the stage",
    otherGaps: staged ? otherGaps(s) : [],
    notMeasured: staged ? notMeasured(s) : "",
    missingTests: staged && missingTests(s).length ? `Not measured: ${missingTests(s).join(", ")}.` : "",
    kind: !staged ? "This report gives no stage." : scored?.score.status === "ok" ? "Stage and research probability." : "Stage-only report. No outcome probability is included.",
    evidence: staged ? evidenceRows(s) : [],
    inputs: enteredValues(input),
    prediction: scored ? prediction({ ...scored, input }) : null,
    example,
    version: VERSION_LINE,
  };
}

/** Plain text for the copy button. */
export function reportText(r) {
  const bullets = (items) => items.map((t) => `- ${t}`);
  const block = (title, lines) => (lines.length ? ["", title, ...lines] : []);
  return [
    "MOSI 2.0 research summary", r.kind, NOTICE, ...(r.example ? [r.example] : []),
    "", r.headline, ...(r.basis ? [r.basis] : []), ...(r.message ? [r.message] : []),
    ...r.chips.map((c) => `${c.code} ${c.name}: ${c.detail}`),
    ...block("Why this stage", r.rule ? [r.rule, ...bullets(r.reasons)] : []),
    ...block("What would settle it", r.cannotNarrow ? [r.cannotNarrow] : bullets(r.settle.map((x) => x.label))),
    ...block("Recorded, but does not raise the stage", bullets(r.noted)),
    ...block(r.gapsTitle, bullets(r.otherGaps)),
    ...block("Tests", r.notMeasured ? [r.notMeasured] : []),
    ...(r.prediction ? block("Research probability", [
      r.prediction.probability ? `${r.prediction.probability}. ${r.prediction.sentence}` : r.prediction.problem,
      ...bullets([...r.prediction.reasons, ...r.prediction.substitutions]),
      ...r.prediction.facts.map(([k, v]) => `${k}: ${v}`), ...r.prediction.inputs.map((x) => `${x.label}: ${x.value}`), r.prediction.caution]) : []),
    ...block("Entered answers", r.inputs.map((x) => `${x.label}: ${x.value}`)),
    "", r.version,
  ].join("\n");
}
