/** Every staging question, in display order. The form, validation and summary all read this list. */
const opt = (value, label) => ({ value, label });

const EVIDENCE = [
  opt("present", "Present"),
  opt("not_established", "Not established"),
  opt("unknown", "Unknown"),
  opt("conflicting", "Conflicting"),
];
const domain = (id, label, help = "") => ({ id, section: "cardiometabolic", type: "choice", label, help, options: EVIDENCE });
const number = (id, section, label, unit, min, max, showIf, extra = {}) =>
  ({ id, section, type: "number", label, unit, min, max, showIf, ...extra });

const onDialysis = (v) => v.dialysis === "established";
const hasTx = (v) => v.transplant === "yes";
const solidTx = (v) => hasTx(v) && v.txOrgan && v.txOrgan !== "tissue";

export const QUESTIONS = [
  { id: "adult", section: "population", type: "choice", label: "Is this an adult case?",
    options: [opt("yes", "Yes"), opt("no", "No"), opt("unknown", "Unknown")] },

  { id: "bmiMethod", section: "anthropometrics", type: "choice", label: "How will you enter BMI?",
    help: "Only the selected method is used. Switching clears the other values.",
    options: [opt("direct", "BMI"), opt("metric", "cm and kg"), opt("us", "ft, in and lb")] },
  number("bmiDirect", "anthropometrics", "Baseline BMI", "kg/m²", 10, 150, (v) => v.bmiMethod === "direct",
    { help: "Enter the unrounded value. 34.96 and 35.0 fall in different classes." }),
  number("heightCm", "anthropometrics", "Measured height", "cm", 100, 250, (v) => v.bmiMethod === "metric"),
  number("weightKg", "anthropometrics", "Measured weight", "kg", 20, 500, (v) => v.bmiMethod === "metric"),
  number("heightFt", "anthropometrics", "Measured height, feet", "ft", 3, 8, (v) => v.bmiMethod === "us", { integer: true }),
  number("heightIn", "anthropometrics", "Measured height, inches", "in", 0, 11.99, (v) => v.bmiMethod === "us"),
  number("weightLb", "anthropometrics", "Measured weight", "lb", 45, 1100, (v) => v.bmiMethod === "us"),

  domain("htn", "Hypertension"),
  domain("lipids", "Dyslipidemia"),
  domain("osa", "Obstructive sleep apnea"),
  domain("dysglycemia", "Dysglycemia", "Diabetes or prediabetes, by accepted diagnosis codes or repeated HbA1c. Both together count once."),

  { id: "siReviewer", section: "organ", type: "choice", stacked: true,
    label: "Highest Si tier assigned by the reviewer",
    help: "Apply the accepted MOSI 2.0 definition to kidney, microvascular, cardiovascular, liver, neurologic and laboratory evidence. FIB-4, persistent eGFR below 15, dialysis and transplant are asked separately below.",
    options: [
      opt("si0", "Si0: no qualifying evidence after review"), opt("si1", "Si1"), opt("si2", "Si2"), opt("si3", "Si3"),
      opt("unknown", "Unknown or not assessed"), opt("conflicting", "Conflicting evidence"),
    ] },
  { id: "uacr", section: "organ", type: "choice", stacked: true, label: "Persistent urine albumin-creatinine ratio (UACR) evidence",
    help: "If confirmed positive, include it in the reviewer-assigned tier. If unmeasured, higher tiers stay possible.",
    options: [opt("positive", "Confirmed positive and persistent"), opt("not_positive", "Measured, persistent elevation not established"),
      opt("unmeasured", "Not measured"), opt("conflicting", "Conflicting evidence")] },
  { id: "fib4Status", section: "organ", type: "choice", label: "Is a verified FIB-4 value available?",
    help: "A value above 2.67 qualifies as Si2. If not available, Si2 stays possible.",
    options: [opt("value", "Yes"), opt("not_assessed", "Not available")] },
  number("fib4", "organ", "FIB-4", "index", 0, 100, (v) => v.fib4Status === "value"),
  { id: "persistentEgfr", section: "organ", type: "choice", stacked: true, label: "Persistent eGFR below 15 mL/min/1.73 m²",
    help: "Established means every accepted criterion is met: persistence, recency, exclusion of acute episodes, and no recovery. Qualifies as Si3.",
    options: [opt("established", "Established"), opt("not_established", "Not established after review"),
      opt("single", "Only a single value below 15"), opt("unknown", "Unknown or not assessed"), opt("conflicting", "Conflicting evidence")] },

  { id: "dialysis", section: "organ", type: "choice", stacked: true, label: "Dialysis evidence",
    help: "Newly started dialysis counts as maintenance when it is explicitly documented as maintenance.",
    options: [opt("none", "None established after review"), opt("established", "Maintenance dialysis documented"),
      opt("acute_only", "Acute treatment only, including G0491 alone"), opt("generic", "Generic dialysis procedure only"),
      opt("unknown", "Unknown or not assessed"), opt("conflicting", "Conflicting evidence")] },
  { id: "dialysisLast", section: "organ", type: "choice", label: "When was the most recent maintenance dialysis?", showIf: onDialysis,
    options: [opt("days", "Days are known"), opt("unknown", "Unknown")] },
  number("dialysisDays", "organ", "Most recent dialysis, days before baseline", "days", 0, 36500,
    (v) => onDialysis(v) && v.dialysisLast === "days", { integer: true, help: "Active means 45 days or fewer." }),
  { id: "recovery", section: "organ", type: "choice", stacked: true, label: "Evidence of kidney recovery", showIf: onDialysis,
    help: "One reassuring result does not establish recovery.",
    options: [opt("none", "No recovery evidence"), opt("sustained", "Sustained recovery under the accepted rules"),
      opt("single", "Single reassuring result only"), opt("unknown", "Unknown or not assessed"), opt("conflicting", "Conflicting evidence")] },
  { id: "dialysisAcute", section: "organ", type: "choice", label: "Was there also an acute dialysis episode?", showIf: onDialysis,
    help: "Recorded only. An acute episode does not cancel established maintenance dialysis.",
    options: [opt("yes", "Yes"), opt("no", "No"), opt("unknown", "Unknown")] },

  { id: "transplant", section: "organ", type: "choice", stacked: true, label: "Transplant history",
    options: [opt("none", "None established after review"), opt("yes", "Transplant recipient"),
      opt("unknown", "Unknown or not assessed"), opt("conflicting", "Conflicting evidence")] },
  { id: "txOrgan", section: "organ", type: "choice", stacked: true, label: "What was transplanted?", showIf: hasTx,
    options: [opt("kidney", "Kidney, alone or with another organ"), opt("nonkidney", "Solid organ other than kidney"),
      opt("tissue", "Tissue, cornea or bone marrow"), opt("unknown", "Unknown")] },
  { id: "txFunction", section: "organ", type: "choice", stacked: true, label: "Current graft function", showIf: solidTx,
    help: "A normal eGFR, or the lack of a failure code, does not show that a non-kidney graft is functioning. A kidney graft with eGFR 20 to 29 is not failed on that value alone.",
    options: [opt("functioning", "Verified functioning"), opt("failed", "Qualifying current failure"),
      opt("unknown", "Unknown"), opt("conflicting", "Conflicting evidence")] },
  { id: "txTiming", section: "organ", type: "choice", stacked: true, label: "Was the transplant before baseline?", showIf: solidTx,
    help: "An exact date is not needed.",
    options: [opt("before", "Yes, confirmed"), opt("uncertain", "Uncertain"), opt("after", "No, after baseline")] },
  { id: "txSignals", section: "organ", type: "choice", label: "Rejection, infection or waitlisting recorded?", showIf: solidTx,
    help: "Recorded only. None of these establishes graft failure.",
    options: [opt("yes", "Yes"), opt("no", "No"), opt("unknown", "Unknown")] },
];

export const isVisible = (q, values) => !q.showIf || Boolean(q.showIf(values));

export const SECTIONS = [
  { id: "population", title: "Population", help: "" },
  { id: "anthropometrics", title: "Anthropometrics", help: "" },
  { id: "cardiometabolic", title: "Cardiometabolic conditions",
    help: "Each condition present adds one O point. “Not established” means you looked and found no qualifying evidence, not that the condition is ruled out. Unknown and conflicting answers keep both possibilities open." },
  { id: "organ", title: "Organ function and transplant", help: "" },
];
