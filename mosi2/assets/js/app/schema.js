/**
 * Every staging question, in display order. The form, validation and reports all read this list.
 *
 * role      why the answer is collected: applicability, staging, or certainty (evidence behind a staging answer)
 * optional  may stay blank; blank means "not measured" and is reported that way
 * help      [short explanation, longer definition], shown from the information button
 */
import { DIALYSIS_WINDOW_DAYS, FIB4_THRESHOLD, FIB4_WINDOW_DAYS, GRAFT_FAILURE_WINDOW_DAYS, NONKIDNEY_ORGANS } from "../domain/evidence.js";

const opt = (value, label) => ({ value, label });
const FOUND = [opt("present", "Documented"), opt("not_established", "Not found"), opt("unknown", "Unknown")];

const choice = (id, group, label, options, extra = {}) => ({ id, group, type: "choice", role: "staging", label, options, ...extra });
const number = (id, group, label, unit, min, max, extra = {}) => ({ id, group, type: "number", role: "staging", label, unit, min, max, ...extra });

const detailed = (v) => v.organReview === "enter";
const maintenance = (v) => detailed(v) && v.dialysis === "maintenance";
const SOLID = ["kidney", ...NONKIDNEY_ORGANS, "unspecified"];

export const QUESTIONS = [
  /* Baseline */
  choice("adult", "baseline", "Is the person 18 or older?", [opt("yes", "Yes"), opt("no", "No"), opt("unknown", "Unknown")],
    { role: "applicability", row: true, short: "Age 18 or older" }),
  choice("bmiMethod", "baseline", "Enter BMI as", [opt("direct", "BMI"), opt("metric", "Height and weight, metric"), opt("us", "Height and weight, US")],
    { role: "display", initial: "direct" }),
  number("bmiDirect", "baseline", "Baseline BMI", "kg/m²", 10, 150, { showIf: (v) => v.bmiMethod === "direct",
    help: ["Enter BMI as recorded, without rounding. For example, 34.96 is class M1 and 35 is class M2.",
      "Baseline is the point before treatment, not today. The study used a weight from 180 days to 1 day before surgery, or from 90 days before medication up to the day it started. Classes begin at exactly 30, 35, 40, 45 and 50. BMI below 30 is outside the scope of the tool."] }),
  number("heightCm", "baseline", "Measured height", "cm", 100, 250, { showIf: (v) => v.bmiMethod === "metric" }),
  number("weightKg", "baseline", "Measured weight", "kg", 20, 500, { showIf: (v) => v.bmiMethod === "metric" }),
  number("heightFt", "baseline", "Measured height, feet", "ft", 3, 8, { showIf: (v) => v.bmiMethod === "us", integer: true }),
  number("heightIn", "baseline", "Measured height, inches", "in", 0, 11.99, { showIf: (v) => v.bmiMethod === "us" }),
  number("weightLb", "baseline", "Measured weight", "lb", 45, 1100, { showIf: (v) => v.bmiMethod === "us" }),

  /* Metabolic conditions */
  choice("htn", "metabolic", "Hypertension", FOUND, { row: true,
    help: ["A documented diagnosis adds one O point.", "The O score counts four conditions once each: hypertension, dyslipidemia, obstructive sleep apnea, and diabetes or prediabetes. Three and four conditions are both shown as O3."] }),
  choice("lipids", "metabolic", "Dyslipidemia", FOUND, { row: true,
    help: ["A documented diagnosis, such as high cholesterol or high triglycerides, adds one O point.", "A single lipid result without a diagnosis does not count here."] }),
  choice("osa", "metabolic", "Obstructive sleep apnea", FOUND, { row: true,
    help: ["A documented diagnosis adds one O point.", "Snoring or suspected sleep apnea does not count. Choose Unknown if testing is still under way."] }),
  choice("glycemia", "metabolic", "Diabetes or prediabetes", [
    opt("t2d", "Type 2 diabetes, documented"), opt("prediabetes", "Prediabetes, documented"),
    opt("lab", "Repeated HbA1c meets the study criterion, neither of these documented"),
    opt("t1d", "Type 1 diabetes only"), opt("other", "Another type of diabetes, HbA1c criterion not confirmed"),
    opt("not_established", "Not found"), opt("unknown", "Unknown, or type unclear")],
    { help: ["Any of the first three answers adds one O point. They never add two.",
      "Only documented type 2 diabetes opens the diabetic kidney, eye and nerve disease routes. An HbA1c result alone does not. The study has an exact rule for repeated HbA1c, including ranges, separate dates and diabetes type. That rule is not built in, so choose the answer only if the study definition is confirmed; two results of 5.7% or above are not enough. Type 1 diabetes alone adds no point. Another type leaves the point open. If type 2 diabetes or prediabetes is also documented, choose that."] }),

  /* Organ evidence */
  choice("organReview", "organ", "Does the record document any of these?", [
    opt("none", "None found after review"), opt("enter", "Yes, or some need checking"), opt("unknown", "Record not reviewed")],
    { short: "Organ evidence review", list: ["Diabetic kidney, eye or nerve disease", "Chronic kidney disease or dialysis", "Cirrhosis",
      "Coronary artery disease or heart failure", "Stroke or TIA", "Organ transplant"],
    help: ["“None found” means you checked for every condition listed and found no documented diagnosis.",
      "It does not mean the organs are healthy. Symptoms, suspicion and unspecified “kidney damage” do not count as documented disease. If you have not checked, choose “Record not reviewed”; the result then shows every stage still possible."] }),

  choice("ckd", "kidney", "Chronic kidney disease, not on dialysis", FOUND, { row: true, showIf: detailed,
    help: ["A documented chronic kidney disease diagnosis qualifies as Si2. No urine albumin result is needed.",
      "This does not supply a missing eGFR value for a prediction model. Acute kidney injury, kidney stones, isolated protein in the urine and unspecified “kidney damage” are not chronic kidney disease. Chronic kidney disease is not the same as kidney failure, which is Si3."] }),
  choice("microvascular", "kidney", "Diabetic kidney, eye or nerve disease", FOUND, { row: true,
    showIf: (v) => detailed(v) && (v.glycemia === "t2d" || v.glycemia === "unknown"),
    help: ["Documented diabetic nephropathy, retinopathy or neuropathy qualifies as Si1 in a person with documented type 2 diabetes.",
      "A UACR result is not needed when the diagnosis is documented. A persistent UACR elevation is a separate route to the same tier, under optional laboratory evidence."] }),
  choice("dialysis", "kidney", "Dialysis", [
    opt("maintenance", "Maintenance dialysis documented, now or in the past"),
    opt("nonqualifying", "Only acute treatment, access surgery, planning or a single unspecified procedure"),
    opt("not_established", "Not found"), opt("unknown", "Unknown")],
    { showIf: detailed,
      help: ["Maintenance dialysis is long-term dialysis for kidney failure. Newly started dialysis counts if the record explicitly calls it maintenance or chronic.",
        "There is no need to wait 90 days. If there were repeated sessions and the record does not say why, choose Unknown, because they may be prolonged acute treatment. Billing code G0491 alone means acute treatment. An acute episode does not cancel established maintenance dialysis."] }),
  choice("dialysisRecency", "kidney", "Most recent maintenance dialysis", [
    opt("within", `${DIALYSIS_WINDOW_DAYS} days or less before baseline`), opt("beyond", `More than ${DIALYSIS_WINDOW_DAYS} days before baseline`), opt("unknown", "Unknown")],
    { role: "certainty", showIf: maintenance,
      help: [`Dialysis is current if it took place ${DIALYSIS_WINDOW_DAYS} days or less before baseline.`, "An older date does not prove recovery."] }),
  number("dialysisDays", "kidney", "Days before baseline", "days", 0, 36500, { role: "certainty", integer: true, optional: true, noun: "days before baseline",
    showIf: (v) => maintenance(v) && (v.dialysisRecency === "within" || v.dialysisRecency === "beyond") }),
  choice("recovery", "kidney", "Is the sustained recovery criterion met?", [opt("met", "Met"), opt("not_met", "Not met"), opt("unknown", "Unknown")],
    { role: "certainty", row: true, showIf: (v) => maintenance(v) && (v.dialysisRecency === "beyond" || v.dialysisRecency === "unknown"),
      note: "At least two outpatient eGFR values of 20 or above, at least 30 days apart, all more than 30 days after the last dialysis or kidney transplant.",
      help: ["One reassuring result is not enough.", "Values taken during acute illness do not count, and neither do values that conflict with ongoing dialysis. The second value can be no earlier than day 61 after the last dialysis."] }),

  choice("cirrhosis", "liver", "Cirrhosis", FOUND, { row: true, showIf: detailed,
    help: ["Documented cirrhosis qualifies as Si2.", "Fatty liver disease alone does not. A FIB-4 result is a separate route, under optional laboratory evidence."] }),

  choice("cardiac", "vascular", "Coronary artery disease or heart failure", FOUND, { row: true, showIf: detailed,
    help: ["Either documented diagnosis qualifies as Si2.", "Chest pain, a raised risk score or a family history does not count."] }),
  choice("stroke", "vascular", "Stroke or TIA", FOUND, { row: true, showIf: detailed,
    help: ["A documented stroke or transient ischemic attack (TIA) qualifies as Si2.", "Symptoms without a diagnosis do not count."] }),

  { id: "transplant", group: "transplant", type: "select", role: "staging", label: "Transplant before baseline", showIf: detailed, options: [
    opt("none", "None found"), opt("kidney", "Kidney, alone or with another organ"), opt("liver", "Liver"), opt("heart", "Heart"), opt("lung", "Lung"),
    opt("pancreas", "Pancreas"), opt("intestine", "Intestine"), opt("multiple_nonkidney", "More than one organ, none a kidney"),
    opt("unspecified", "Solid organ, not specified"), opt("tissue", "Tissue, cornea, marrow or stem cells only"), opt("unknown", "Unknown whether there was a transplant")],
  help: ["A date is not needed, as long as the transplant took place before baseline.",
    "If you cannot tell whether it came before baseline, choose Unknown. The tool never assumes which organ was transplanted."] },
  choice("graft", "transplant", "Current function of the transplanted organ", [
    opt("functioning", "Confirmed functioning"), opt("failed", "Qualifying current failure documented"), opt("unknown", "Unknown")],
    { showIf: (v) => detailed(v) && SOLID.includes(v.transplant),
      help: ["Current failure of the transplanted organ qualifies as Si3. A functioning kidney transplant is Si2. Other functioning transplants do not raise the stage by themselves.",
        `Qualifying failure is recorded for a named organ at an active encounter within ${GRAFT_FAILURE_WINDOW_DAYS} days of baseline, without recovery and not just around the time of the transplant. The study’s exact code list is not built in, so confirm the criterion yourself. If the organ is not named, the stage stays open. Rejection, infection, waitlisting or immune-suppressing medication is not failure. For organs other than the kidney, a normal eGFR or the lack of a failure code does not confirm function. A kidney transplant with eGFR 20 to 29 has not failed on that value alone.`] }),

  /* Optional laboratory evidence */
  choice("egfr", "labs", "Persistent low eGFR", [
    opt("below15", "Below 15: two outpatient values at least 90 days apart, the latest 180 days or less before baseline, no recovery"),
    opt("below60", "Below 60: two outpatient values at least 90 days apart, with none of 60 or above between them"),
    opt("not_met", "Measured, neither criterion met"),
    opt("conflicting", "Values conflict on timing, acute illness or recovery")],
    { optional: true, blank: "Not measured or not entered", testName: "eGFR",
      help: ["Persistent eGFR below 60 qualifies as Si2, and below 15 as Si3. Units are mL/min/1.73 m², using the CKD-EPI 2021 equation.",
        "One low value does not establish either. An eGFR from 15 to 29 is not Si3. Leave out values taken during acute kidney illness or around a kidney transplant. If chronic kidney disease is already documented, this is needed only to check for Si3."] }),
  choice("uacr", "labs", "Urine albumin-to-creatinine ratio (UACR)", [
    opt("persistent", "30 mg/g or above on at least two outpatient dates at least 90 days apart, with no normal result between"),
    opt("not_met", "Measured, criterion not met")],
    { optional: true, blank: "Not measured or not entered", testName: "UACR",
      help: ["UACR is a urine test. It is not serum albumin, the albumin-to-globulin ratio or a general urine protein result.",
        "It counts only with documented type 2 diabetes, where a persistent elevation qualifies as Si1. One raised result is not enough. Any outpatient results from before baseline can be used; there is no fixed look-back. Leaving it blank does not change the stage, but does not show that the kidneys are normal either."] }),
  number("fib4", "labs", "FIB-4", "index", 0, 100, { optional: true, testName: "FIB-4",
    help: [`FIB-4 is a liver fibrosis score. A value above ${FIB4_THRESHOLD} qualifies as Si2. Exactly ${FIB4_THRESHOLD} does not.`,
      `Enter the most recent qualifying value from the ${FIB4_WINDOW_DAYS} days before baseline: up to the day before surgery, or up to the day medication starts. Leaving it blank does not change the stage, but does not show that the liver is normal either.`] }),
];

export const GROUPS = {
  baseline: { section: "baseline" },
  metabolic: { section: "metabolic" },
  organ: { section: "organ" },
  kidney: { section: "organ", title: "Kidney and diabetes complications" },
  liver: { section: "organ", title: "Liver" },
  vascular: { section: "organ", title: "Heart and brain" },
  transplant: { section: "organ", title: "Transplant" },
  labs: { section: "organ" },
};

export const question = (id) => QUESTIONS.find((q) => q.id === id);
export const isVisible = (q, values) => !q.showIf || Boolean(q.showIf(values));
export const optionLabel = (id, value) => question(id).options.find((o) => o.value === value)?.label ?? null;
