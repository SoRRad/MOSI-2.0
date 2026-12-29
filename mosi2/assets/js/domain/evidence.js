/**
 * Evidence layer: turns validated answers into route findings. No DOM, no stage logic.
 *
 * Each finding lists the Si tiers its evidence leaves possible:
 *   met              a qualifying criterion is documented
 *   not_established  reviewed, no qualifying criterion
 *   not_measured     optional test absent; adds nothing and leaves nothing open
 *   unresolved       unknown or conflicting disease or function; keeps tiers open
 *   not_applicable   the route cannot count for this case
 */
export const DIALYSIS_WINDOW_DAYS = 45;
export const RECOVERY_MIN_DAYS = 61;
export const FIB4_THRESHOLD = 2.67;
export const FIB4_WINDOW_DAYS = 365;
export const GRAFT_FAILURE_WINDOW_DAYS = 180;
export const O_DOMAINS = ["htn", "lipids", "osa"];
export const NONKIDNEY_ORGANS = ["liver", "heart", "lung", "pancreas", "intestine", "multiple_nonkidney"];

const CRITERIA = {
  htn: "Documented hypertension",
  lipids: "Documented dyslipidemia",
  osa: "Documented obstructive sleep apnea",
  glycemia: "Documented type 2 diabetes or prediabetes, or the repeated-HbA1c criterion",
  microvascular: "Documented type 2 diabetes with documented diabetic nephropathy, retinopathy or neuropathy",
  uacr: "Documented type 2 diabetes with outpatient UACR ≥30 mg/g on at least 2 dates ≥90 days apart",
  ckd: "Documented chronic kidney disease, not on dialysis",
  egfr: "Outpatient eGFR <60 (Si2) or <15 (Si3) on 2 dates ≥90 days apart",
  dialysis: `Maintenance dialysis active ≤${DIALYSIS_WINDOW_DAYS} days before baseline`,
  cirrhosis: "Documented cirrhosis",
  fib4: `Most recent FIB-4 in the ${FIB4_WINDOW_DAYS} days before baseline >${FIB4_THRESHOLD}`,
  cardiac: "Documented coronary artery disease or heart failure",
  stroke: "Documented stroke or TIA",
  transplant: "Kidney-containing transplant (Si2), or current failure of a transplanted solid organ (Si3)",
};

const finding = (route, state, tiers, text, supplied, field = route) =>
  ({ route, field, criterion: CRITERIA[route], supplied: supplied ?? null, tiers, state, text });

export const UNRESOLVED_DIALYSIS = "Current dialysis status is unresolved. Maintenance dialysis was documented, but recent ongoing treatment or sustained recovery has not been established.";

/** Answers to the diagnosis questions, taking the section-level review into account. */
export function diagnosisAnswer(input, id) {
  if (input.organReview === "enter") return input[id];
  if (input.organReview === "none") return id === "transplant" ? "none" : "not_established";
  return "unknown";
}
const answerField = (input, id) => (input.organReview === "enter" ? id : "organReview");

function metabolic(input) {
  const names = { htn: "Hypertension", lipids: "Dyslipidemia", osa: "Obstructive sleep apnea" };
  const rows = O_DOMAINS.map((id) => ({
    present: finding(id, "met", null, `${names[id]} adds one O point.`, input[id]),
    not_established: finding(id, "not_established", null, `${names[id]} was not established after review.`, input[id]),
  }[input[id]] ?? finding(id, "unresolved", null, `It is unknown whether ${names[id].toLowerCase()} is present.`, input[id])));
  const glycemia = {
    t2d: ["met", "Documented type 2 diabetes adds one O point."],
    prediabetes: ["met", "Documented prediabetes adds one O point."],
    lab: ["met", "The repeated-HbA1c criterion adds one O point. It does not document type 2 diabetes."],
    t1d: ["not_applicable", "Type 1 diabetes alone is excluded from this condition, so it adds no O point. That does not make it a normal finding."],
    not_established: ["not_established", "Diabetes and prediabetes were not established after review."],
    other: ["unresolved", "Another type of diabetes does not count as type 2 diabetes. The O point stays open until prediabetes or the repeated-HbA1c criterion is confirmed or ruled out."],
  }[input.glycemia] ?? ["unresolved", "Diabetes status is unknown."];
  return [...rows, finding("glycemia", glycemia[0], null, glycemia[1], input.glycemia)];
}

/** Diagnoses that establish Si2 when documented. */
const SI2_DIAGNOSES = {
  ckd: ["Documented chronic kidney disease qualifies as Si2. No urine albumin result is needed.", "chronic kidney disease"],
  cirrhosis: ["Documented cirrhosis qualifies as Si2.", "cirrhosis"],
  cardiac: ["Documented coronary artery disease or heart failure qualifies as Si2.", "coronary artery disease or heart failure"],
  stroke: ["Documented stroke or TIA qualifies as Si2.", "stroke or TIA"],
};
function si2Diagnosis(input, id) {
  const answer = diagnosisAnswer(input, id);
  const [met, name] = SI2_DIAGNOSES[id];
  const at = answerField(input, id);
  if (answer === "present") return finding(id, "met", [2], met, answer, at);
  if (answer === "not_established") return finding(id, "not_established", [0], `No documented ${name} after review.`, answer, at);
  return finding(id, "unresolved", [0, 2], `It is unknown whether ${name} is documented. If so, it is Si2.`, answer, at);
}

function microvascular(input) {
  const at = answerField(input, "microvascular");
  if (input.glycemia !== "t2d" && input.glycemia !== "unknown") {
    return finding("microvascular", "not_applicable", [0], "This route counts only with documented type 2 diabetes.", null, "glycemia");
  }
  const answer = diagnosisAnswer(input, "microvascular");
  if (answer === "not_established") {
    return finding("microvascular", "not_established", [0], "No documented diabetic kidney, eye or nerve disease after review.", answer, at);
  }
  if (input.glycemia === "unknown") {
    return finding("microvascular", "unresolved", [0, 1],
      "Diabetic kidney, eye or nerve disease counts only with documented type 2 diabetes, and diabetes status is unknown.", answer, "glycemia");
  }
  return answer === "present"
    ? finding("microvascular", "met", [1], "Type 2 diabetes with documented diabetic kidney, eye or nerve disease qualifies as Si1.", answer, at)
    : finding("microvascular", "unresolved", [0, 1], "It is unknown whether diabetic kidney, eye or nerve disease is documented. If so, it is Si1.", answer, at);
}

function uacr(input) {
  if (input.uacr === undefined || input.uacr === null) return finding("uacr", "not_measured", [0], "Urine albumin-to-creatinine ratio was not entered.", null);
  if (input.uacr !== "persistent") {
    return finding("uacr", "not_established", [0], "Persistent UACR of 30 mg/g or above was not established.", input.uacr);
  }
  if (input.glycemia === "t2d") return finding("uacr", "met", [1], "Type 2 diabetes with persistent UACR of 30 mg/g or above qualifies as Si1.", input.uacr);
  if (input.glycemia === "unknown") {
    return finding("uacr", "unresolved", [0, 1], "Persistent UACR elevation counts only with documented type 2 diabetes, and diabetes status is unknown.", input.uacr, "glycemia");
  }
  return finding("uacr", "not_applicable", [0], "Persistent UACR elevation is recorded, but this route counts only with documented type 2 diabetes.", input.uacr);
}

function egfr(input) {
  switch (input.egfr) {
    case null:
    case undefined: return finding("egfr", "not_measured", [0], "Persistent eGFR evidence was not entered.", null);
    case "below15": return finding("egfr", "met", [3], "Persistent eGFR below 15 without recovery qualifies as Si3.", input.egfr);
    case "below60": return finding("egfr", "met", [2], "Persistent eGFR below 60 qualifies as Si2. No urine albumin result is needed.", input.egfr);
    case "not_met": return finding("egfr", "not_established", [0], "Neither persistent eGFR criterion is met. One low value does not establish persistence.", input.egfr);
    default: return finding("egfr", "unresolved", [0, 2, 3], "The eGFR values conflict on timing, acute illness or recovery, so Si2 and Si3 remain possible.", input.egfr);
  }
}

function dialysis(input) {
  const answer = diagnosisAnswer(input, "dialysis");
  const at = answerField(input, "dialysis");
  const make = (state, tiers, text, field = at) => finding("dialysis", state, tiers, text, answer, field);
  if (answer === "not_established") return make("not_established", [0], "No dialysis was documented after review.");
  if (answer === "nonqualifying") {
    return make("not_established", [0], "Acute treatment, access surgery, planning or a single unspecified procedure does not establish maintenance dialysis.");
  }
  if (answer !== "maintenance") return make("unresolved", [0, 2, 3], "It is unknown whether there was maintenance dialysis. None, or acute treatment only, adds nothing. Current maintenance dialysis is Si3. Past maintenance dialysis without proven recovery is Si2 or Si3.");
  if (input.dialysisRecency === "within") {
    return make("met", [3], `Maintenance dialysis within ${DIALYSIS_WINDOW_DAYS} days of baseline qualifies as Si3.`);
  }
  if (input.recovery === "met") return make("not_established", [0], "Past maintenance dialysis was followed by sustained recovery.");
  if (input.dialysisRecency === "beyond" && diagnosisAnswer(input, "transplant") === "kidney" && input.graft === "functioning") {
    return make("not_established", [0], "Past maintenance dialysis is settled by the confirmed functioning kidney transplant.");
  }
  return make("unresolved", [2, 3], UNRESOLVED_DIALYSIS, input.dialysisRecency === "beyond" ? "recovery" : "dialysisRecency");
}

function fib4(input) {
  if (input.fib4 === undefined || input.fib4 === null) return finding("fib4", "not_measured", [0], "FIB-4 was not entered.", null);
  return input.fib4 > FIB4_THRESHOLD
    ? finding("fib4", "met", [2], `FIB-4 above ${FIB4_THRESHOLD} qualifies as Si2.`, input.fib4)
    : finding("fib4", "not_established", [0], `FIB-4 is not above ${FIB4_THRESHOLD}.`, input.fib4);
}

function transplant(input) {
  const organ = diagnosisAnswer(input, "transplant");
  const at = answerField(input, "transplant");
  const make = (state, tiers, text, field = at) => finding("transplant", state, tiers, text, organ, field);
  if (organ === "none") return make("not_established", [0], "No transplant was documented after review.");
  if (organ === "tissue") return make("not_established", [0], "Tissue, cornea, marrow or stem-cell transplant does not establish organ failure.");
  if (organ === "kidney") {
    if (input.graft === "functioning") return make("met", [2], "A functioning kidney transplant carries a minimum of Si2.");
    if (input.graft === "failed") return make("met", [3], "Current failure of the transplanted kidney qualifies as Si3.");
    return make("unresolved", [2, 3], "A kidney transplant is at least Si2. Its current function is unknown, so Si3 remains possible.", "graft");
  }
  if (NONKIDNEY_ORGANS.includes(organ)) {
    if (input.graft === "functioning") return make("not_established", [0], "A functioning transplant of an organ other than the kidney does not raise the stage by itself.");
    if (input.graft === "failed") return make("met", [3], "Current failure of the transplanted organ qualifies as Si3.");
    return make("unresolved", [0, 3], "The current function of the transplanted organ is unknown. If it has failed, it is Si3.", "graft");
  }
  if (organ === "unspecified") {
    if (input.graft === "functioning") return make("unresolved", [0, 2], "The transplanted organ is not specified. If it includes a kidney, the minimum is Si2.");
    return make("unresolved", [0, 2, 3], input.graft === "failed"
      ? "Transplant failure is recorded, but not for which organ. Only current failure of a named organ qualifies as Si3, so check which organ failed and how the failure is documented."
      : "The transplanted organ is not specified, so neither a kidney transplant nor failure of a specific organ can be confirmed.");
  }
  return make("unresolved", [0, 2, 3], "It is unknown whether there has been a transplant.");
}

/** Every route, in display order. This list is the single trace used on screen, in print and in copied text. */
export function collectEvidence(input) {
  return [
    ...metabolic(input),
    microvascular(input), uacr(input), si2Diagnosis(input, "ckd"), egfr(input), dialysis(input),
    si2Diagnosis(input, "cirrhosis"), fib4(input), si2Diagnosis(input, "cardiac"), si2Diagnosis(input, "stroke"),
    transplant(input),
  ];
}
