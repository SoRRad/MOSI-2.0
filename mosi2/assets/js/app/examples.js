/** Invented cases for demonstration. None describes a real person. */
const clear = {
  adult: "yes", bmiMethod: "direct", htn: "not_established", lipids: "not_established", osa: "not_established",
  dysglycemia: "not_established", siReviewer: "si0", uacr: "not_positive", fib4Status: "value", fib4: "1.1",
  persistentEgfr: "not_established", dialysis: "none", transplant: "none",
};
export const EXAMPLES = [
  { id: "liver", label: "Functioning liver transplant, BMI 37.2", values: { ...clear, bmiDirect: "37.2", htn: "present",
    transplant: "yes", txOrgan: "nonkidney", txFunction: "functioning", txTiming: "before", txSignals: "no" } },
  { id: "three", label: "Three conditions with Si1 evidence, BMI 42.5", values: { ...clear, bmiDirect: "42.5", htn: "present",
    osa: "present", dysglycemia: "present", siReviewer: "si1" } },
  { id: "dialysis", label: "Maintenance dialysis 3 days before baseline, BMI 46", values: { ...clear, bmiDirect: "46", htn: "present",
    siReviewer: "si2", dialysis: "established", dialysisLast: "days", dialysisDays: "3", recovery: "none", dialysisAcute: "no" } },
  { id: "gaps", label: "Unmeasured UACR and FIB-4, BMI 36.4", values: { ...clear, bmiDirect: "36.4", lipids: "present",
    uacr: "unmeasured", fib4Status: "not_assessed", fib4: "" } },
];
