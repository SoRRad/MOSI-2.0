/**
 * MOSI 2.0 staging, architecture AMENDED_ALT_A. Pure functions, no DOM.
 *
 * Evidence that cannot settle a tier is carried as a set of tiers that remain
 * possible. The stage is exact only when every remaining combination agrees.
 */
export const ARCHITECTURE = "AMENDED_ALT_A";
export const DIALYSIS_WINDOW_DAYS = 45;
export const FIB4_THRESHOLD = 2.67;
export const STAGES = ["I", "II", "III", "IV"];
export const O_DOMAINS = ["htn", "lipids", "osa", "dysglycemia"];

/** @returns {1|2|3|4|5|null} null when BMI is below 30, which is out of scope. */
export function mClass(bmi) {
  if (!(bmi >= 30)) return null;
  if (bmi < 35) return 1;
  if (bmi < 40) return 2;
  if (bmi < 45) return 3;
  if (bmi < 50) return 4;
  return 5;
}

/** Raw domain count 0-4 to displayed category; O3 means three or four. */
export const oCategory = (count) => Math.min(count, 3);

/** Ordered assignment: IV, then III, then I, then II. */
export function assignStage(bmi, oCount, si) {
  if (si === 3) return "IV";
  if (si === 2 || (si === 1 && (bmi >= 45 || oCount >= 3))) return "III";
  if (si === 0 && bmi >= 30 && bmi < 40 && oCount <= 1) return "I";
  return "II";
}

const ALL = [0, 1, 2, 3];
const route = (id, tiers, code, text) => ({ id, tiers, code, text });

function reviewerRoute(input) {
  const tier = { si0: 0, si1: 1, si2: 2, si3: 3 }[input.siReviewer];
  if (tier !== undefined) {
    return route("reviewer", [tier], `REVIEWER_SI${tier}`,
      tier === 0
        ? "The reviewer found no qualifying organ evidence outside the separate questions."
        : `The reviewer assigned Si${tier} under the accepted definition.`);
  }
  return input.uacr === "positive"
    ? route("reviewer", [1, 2, 3], "REVIEWER_UNRESOLVED_UACR_POSITIVE",
        "The reviewer-assigned Si tier is unknown or conflicting. The confirmed positive UACR rules out Si0.")
    : route("reviewer", ALL, "REVIEWER_UNRESOLVED", "The reviewer-assigned Si tier is unknown or conflicting.");
}

function uacrRoute(input) {
  if (input.uacr === "positive") {
    return route("uacr", [0], "UACR_POSITIVE",
      "Persistent UACR evidence is confirmed positive and is counted through the reviewer-assigned tier.");
  }
  if (input.uacr === "not_positive") {
    return route("uacr", [0], "UACR_NOT_ESTABLISHED", "Persistent UACR elevation was not established after review.");
  }
  return route("uacr", [0, 1, 2], "UACR_UNRESOLVED",
    "UACR is unmeasured or conflicting. That is not a normal result: UACR evidence could support up to Si2.");
}

function fib4Route(input) {
  if (input.fib4Status !== "value") {
    return route("fib4", [0, 2], "FIB4_UNRESOLVED", `FIB-4 was not assessed. A value above ${FIB4_THRESHOLD} would qualify as Si2.`);
  }
  return input.fib4 > FIB4_THRESHOLD
    ? route("fib4", [2], "FIB4_SI2", `FIB-4 is above ${FIB4_THRESHOLD}, which qualifies as Si2.`)
    : route("fib4", [0], "FIB4_NOT_MET", `FIB-4 is not above ${FIB4_THRESHOLD}.`);
}

function egfrRoute(input) {
  switch (input.persistentEgfr) {
    case "established":
      return route("egfr", [3], "EGFR_PERSISTENT_SI3", "Persistent eGFR below 15 meets the accepted criteria, which qualifies as Si3.");
    case "not_established":
      return route("egfr", [0], "EGFR_NOT_ESTABLISHED", "Persistent eGFR below 15 was not established after review.");
    case "single":
      return route("egfr", [0, 3], "EGFR_SINGLE_VALUE",
        "A single eGFR below 15 does not establish chronic failure, and it does not rule it out.");
    default:
      return route("egfr", [0, 3], "EGFR_UNRESOLVED", "Evidence for persistent eGFR below 15 is unknown or conflicting.");
  }
}

function dialysisRoute(input) {
  const unresolved = (code, text) => route("dialysis", [0, 3], code, text);
  switch (input.dialysis) {
    case "none":
      return route("dialysis", [0], "DIALYSIS_NOT_ESTABLISHED", "No dialysis evidence was established after review.");
    case "acute_only":
      return route("dialysis", [0], "DIALYSIS_ACUTE_ONLY", "Acute-only dialysis evidence does not qualify as maintenance dialysis.");
    case "generic":
      return unresolved("DIALYSIS_GENERIC_PROCEDURE", "A generic dialysis procedure is not enough to establish maintenance dialysis.");
    case "established":
      break;
    default:
      return unresolved("DIALYSIS_UNRESOLVED", "Dialysis evidence is unknown or conflicting.");
  }
  if (input.dialysisLast !== "days") {
    return input.recovery === "sustained"
      ? route("dialysis", [0], "DIALYSIS_RECOVERED", "Maintenance dialysis ended with sustained recovery under the accepted rules.")
      : unresolved("DIALYSIS_ACTIVITY_UNKNOWN", "Maintenance dialysis is documented, but its most recent activity is unknown.");
  }
  if (input.dialysisDays <= DIALYSIS_WINDOW_DAYS) {
    return input.recovery === "sustained" || input.recovery === "conflicting"
      ? unresolved("DIALYSIS_RECOVERY_CONFLICT", `Dialysis within ${DIALYSIS_WINDOW_DAYS} days conflicts with the recovery evidence.`)
      : route("dialysis", [3], "DIALYSIS_CURRENT_SI3", `Maintenance dialysis was active within ${DIALYSIS_WINDOW_DAYS} days, which qualifies as Si3.`);
  }
  return input.recovery === "sustained"
    ? route("dialysis", [0], "DIALYSIS_RECOVERED", "Maintenance dialysis ended with sustained recovery under the accepted rules.")
    : unresolved("DIALYSIS_OUTSIDE_WINDOW",
        `The last recorded dialysis was more than ${DIALYSIS_WINDOW_DAYS} days before baseline. That does not prove recovery.`);
}

function transplantCore(input) {
  const make = (tiers, code, text) => route("transplant", tiers, code, text);
  if (input.txOrgan === "tissue") {
    return make([0], "TX_TISSUE", "Tissue, corneal or bone-marrow transplantation is not solid-organ failure.");
  }
  const fn = input.txFunction;
  if (input.txOrgan === "kidney") {
    if (fn === "functioning") return make([2], "TX_KIDNEY_FLOOR", "A kidney-containing transplant carries a minimum of Si2 (Stage III).");
    if (fn === "failed") return make([3], "TX_KIDNEY_FAILED_SI3", "Qualifying current failure of a kidney-containing transplant is Si3.");
    return make([2, 3], "TX_KIDNEY_FUNCTION_UNRESOLVED",
      "A kidney-containing transplant carries a minimum of Si2. Its current function is unresolved, so Si3 remains possible.");
  }
  if (input.txOrgan === "nonkidney") {
    if (fn === "functioning") return make([0], "TX_NONKIDNEY_FUNCTIONING", "A functioning non-kidney transplant does not raise the stage by itself.");
    return make(ALL, fn === "failed" ? "TX_NONKIDNEY_FAILED" : "TX_NONKIDNEY_FUNCTION_UNRESOLVED",
      fn === "failed"
        ? "The Si tier for current non-kidney graft failure is not in the rules supplied to this tool, so it stays unresolved."
        : "Current function of the non-kidney transplant is unresolved. That is not treated as functioning.");
  }
  return fn === "functioning"
    ? make([0, 2], "TX_ORGAN_UNKNOWN", "The transplanted organ is unknown. If it includes a kidney, the minimum is Si2.")
    : make(ALL, "TX_ORGAN_UNKNOWN", "The transplanted organ and its current function are not both established.");
}

function transplantRoute(input) {
  if (input.transplant === "none") {
    return route("transplant", [0], "TX_NOT_ESTABLISHED", "No transplant history was established after review.");
  }
  if (input.transplant !== "yes") {
    return route("transplant", ALL, "TX_HISTORY_UNRESOLVED", "Transplant history is unknown or conflicting.");
  }
  if (input.txTiming === "after") {
    return route("transplant", [0], "TX_AFTER_BASELINE", "The transplant happened after baseline, so it is not baseline evidence.");
  }
  const core = transplantCore(input);
  if (input.txTiming === "before" || core.tiers.every((t) => t === 0)) return core;
  return route("transplant", [...new Set([0, ...core.tiers])].sort(), "TX_TIMING_UNCERTAIN",
    `${core.text} It is uncertain whether the transplant came before baseline.`);
}

const combineMax = (a, b) => [...new Set(a.flatMap((x) => b.map((y) => Math.max(x, y))))].sort();

/** Every Si route with the tiers it leaves possible, plus the combined tiers. */
export function deriveSi(input) {
  const routes = [reviewerRoute, uacrRoute, fib4Route, egfrRoute, dialysisRoute, transplantRoute].map((f) => f(input));
  return { routes, tiers: routes.reduce((acc, r) => combineMax(acc, r.tiers), [0]) };
}

/** Raw O counts that remain possible, as an inclusive range. */
export function deriveO(input) {
  const min = O_DOMAINS.filter((d) => input[d] === "present").length;
  const open = O_DOMAINS.filter((d) => input[d] === "unknown" || input[d] === "conflicting").length;
  return { min, max: min + open };
}

/**
 * Stage one validated case.
 * status: "exact" | "possible" | "out_of_scope" | "scope_unresolved"
 */
export function stageCase(input) {
  const base = { architecture: ARCHITECTURE, bmi: input.bmi };
  if (input.adult === "no") {
    return { ...base, status: "out_of_scope", code: "NOT_ADULT", text: "MOSI 2.0 staging covers adults only." };
  }
  if (!(input.bmi >= 30)) {
    return { ...base, status: "out_of_scope", code: "BMI_BELOW_30", text: "BMI is below 30 kg/m². This is outside the scope of MOSI 2.0, not a lower stage." };
  }
  if (input.adult !== "yes") {
    return { ...base, status: "scope_unresolved", code: "ADULT_UNKNOWN", text: "Adult status is unknown, so no stage is given." };
  }
  const o = deriveO(input);
  const si = deriveSi(input);
  const found = new Set();
  for (let count = o.min; count <= o.max; count += 1) {
    for (const tier of si.tiers) found.add(assignStage(input.bmi, count, tier));
  }
  const stages = STAGES.filter((s) => found.has(s));
  return { ...base, status: stages.length === 1 ? "exact" : "possible", stages, m: mClass(input.bmi), o, si };
}
