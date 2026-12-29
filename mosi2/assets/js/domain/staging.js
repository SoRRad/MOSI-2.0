/** MOSI 2.0 staging, architecture AMENDED_ALT_A. Pure functions, no DOM. */
import { O_DOMAINS, UNRESOLVED_DIALYSIS, collectEvidence } from "./evidence.js";
import { isNumber } from "./units.js";
import { inputProblem } from "./validation.js";
import { question } from "../app/schema.js";

export const ARCHITECTURE = "AMENDED_ALT_A";
export const STAGES = ["I", "II", "III", "IV"];

/** @returns {1|2|3|4|5|null} null when BMI is below 30, which is out of scope. */
export function mClass(bmi) {
  if (!(bmi >= 30)) return null;
  if (bmi < 35) return 1;
  if (bmi < 40) return 2;
  if (bmi < 45) return 3;
  if (bmi < 50) return 4;
  return 5;
}

/** Raw condition count 0-4 to displayed category; O3 means three or four. */
export const oCategory = (count) => Math.min(count, 3);

/** Ordered assignment: IV, then III, then I, then II. */
export function assignStage(bmi, oCount, si) {
  if (si === 3) return "IV";
  if (si === 2 || (si === 1 && (bmi >= 45 || oCount >= 3))) return "III";
  if (si === 0 && bmi >= 30 && bmi < 40 && oCount <= 1) return "I";
  return "II";
}

const unique = (items) => [...new Set(items)].sort((a, b) => a - b);
const combineMax = (a, b) => unique(a.flatMap((x) => b.map((y) => Math.max(x, y))));

/** Diabetes status sets both an O point and the type 2 diabetes gate, so both must vary together. */
const GLYCEMIA_WORLDS = {
  t2d: ["t2d"], prediabetes: ["prediabetes"], lab: ["lab"], t1d: ["t1d"], not_established: ["not_established"],
  other: ["prediabetes", "not_established"], unknown: ["t2d", "prediabetes", "not_established"],
};
const O_GLYCEMIA = ["t2d", "prediabetes", "lab"];

function evaluate(input) {
  const present = O_DOMAINS.filter((d) => input[d] === "present").length;
  const open = O_DOMAINS.filter((d) => !["present", "not_established"].includes(input[d])).length;
  const found = new Set();
  const counts = [];
  let tiers = [];
  for (const glycemia of GLYCEMIA_WORLDS[input.glycemia]) {
    const world = collectEvidence({ ...input, glycemia }).reduce((acc, r) => (r.tiers ? combineMax(acc, r.tiers) : acc), [0]);
    tiers = unique([...tiers, ...world]);
    const min = present + (O_GLYCEMIA.includes(glycemia) ? 1 : 0);
    for (let count = min; count <= min + open; count += 1) {
      counts.push(count);
      for (const tier of world) found.add(assignStage(input.bmi, count, tier));
    }
  }
  return { stages: STAGES.filter((s) => found.has(s)), o: { min: Math.min(...counts), max: Math.max(...counts) }, si: { tiers } };
}

/** Definite answers to try for each open question, to find out which ones bear on the stage. */
const yesNo = (id) => [{ [id]: "present" }, { [id]: "not_established" }];
const SETTLING_ANSWERS = {
  htn: yesNo("htn"), lipids: yesNo("lipids"), osa: yesNo("osa"),
  glycemia: GLYCEMIA_WORLDS.unknown.map((glycemia) => ({ glycemia })),
  microvascular: yesNo("microvascular"), ckd: yesNo("ckd"), cirrhosis: yesNo("cirrhosis"), cardiac: yesNo("cardiac"), stroke: yesNo("stroke"),
  egfr: ["below15", "below60", "not_met"].map((egfr) => ({ egfr })),
  dialysis: [{ dialysis: "not_established" }, { dialysis: "maintenance", dialysisRecency: "within" }, { dialysis: "maintenance", dialysisRecency: "beyond", recovery: "not_met" }],
  dialysisRecency: [{ dialysisRecency: "within" }, { recovery: "met" }],
  recovery: [{ recovery: "met" }],
  graft: [{ graft: "functioning" }, { graft: "failed" }],
  transplant: [{ transplant: "none" }, { transplant: "kidney", graft: "functioning" }, { transplant: "liver", graft: "functioning" }],
  organReview: [{ organReview: "none" }],
};

/** Questions whose open evidence bears on a stage that is not exact. */
function decidingFields(input, trace) {
  const fields = [...new Set(trace.filter((r) => r.state === "unresolved").map((r) => r.field))];
  const matters = (f, given) => {
    const now = evaluate(given).stages.join();
    return SETTLING_ANSWERS[f].some((patch) => evaluate({ ...given, ...patch }).stages.join() !== now);
  };
  /* Unresolved past dialysis keeps Stage IV open whatever else is answered, so it always counts. */
  const pastDialysis = trace.find((r) => r.text === UNRESOLVED_DIALYSIS)?.field;
  const alone = fields.filter((f) => f === pastDialysis || matters(f, input));
  if (alone.length) return alone;
  /* No single answer changes the stage, so look for answers that do so together with one other. */
  return fields.filter((f) => fields.some((g) => g !== f && SETTLING_ANSWERS[g].some((patch) => matters(f, { ...input, ...patch }))));
}

/** A definite answer can still leave the stage open. Asking for it again would not help. */
const alreadyAnswered = (input, f) => f === "recovery" && input.recovery === "not_met";

/** Reason the case cannot be staged at all, or null. Needs only adult status and BMI. */
export function scopeProblem({ adult, bmi }) {
  if (adult === "no") return { status: "out_of_scope", code: "NOT_ADULT", text: "MOSI 2.0 staging covers adults aged 18 or older." };
  if (isNumber(bmi) && bmi > 0 && bmi < 30) {
    return { status: "out_of_scope", code: "BMI_BELOW_30", text: "BMI is below 30 kg/m². This is outside the scope of MOSI 2.0, not a lower stage." };
  }
  return null;
}

/** Checks the answers again, so that a caller that skips the form cannot get a stage from unusable ones. */
function unusable(input) {
  const { bmi } = input;
  if (bmi === undefined || bmi === null) return { status: "invalid_input", code: "BMI_MISSING", text: "BMI is missing, so no stage is given." };
  const text = isNumber(bmi) && bmi > 0 && bmi <= question("bmiDirect").max ? inputProblem(input) : "BMI is not a usable number, so no stage is given.";
  return text && { status: "invalid_input", code: "INVALID_INPUT", text };
}

/**
 * Stage one validated case.
 * status: "exact" | "possible" | "out_of_scope" | "scope_unresolved" | "invalid_input"
 * exactStage: the one stage the evidence supports, or null; stages: every stage still possible
 * deciding: open questions that keep the stage from being exact; settle: those the user can still answer
 */
export function stageCase(answers) {
  /* A missing answer is unknown, never a finding. */
  const input = { ...answers, glycemia: answers.glycemia ?? "unknown" };
  const base = { architecture: ARCHITECTURE, bmi: input.bmi, exactStage: null };
  const problem = scopeProblem(input) ?? unusable(input);
  if (problem) return { ...base, ...problem };
  if (input.adult !== "yes") {
    return { ...base, status: "scope_unresolved", code: "ADULT_UNKNOWN", text: "It is unknown whether the person is an adult, so no stage is given." };
  }
  const trace = collectEvidence(input);
  const { stages, o, si } = evaluate(input);
  const status = stages.length === 1 ? "exact" : "possible";
  const deciding = status === "possible" ? decidingFields(input, trace) : [];
  return { ...base, status, code: null, text: null, exactStage: status === "exact" ? stages[0] : null, stages, m: mClass(input.bmi), o, si, trace,
    deciding, settle: deciding.filter((f) => !alreadyAnswered(input, f)) };
}
