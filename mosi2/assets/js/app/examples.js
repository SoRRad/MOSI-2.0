/** Invented cases for demonstration. None describes a real person. */
const base = { adult: "yes", bmiMethod: "direct", htn: "not_established", lipids: "not_established", osa: "not_established", glycemia: "not_established", organReview: "none" };
const reviewed = { ...base, organReview: "enter", ckd: "not_established", dialysis: "not_established", cirrhosis: "not_established",
  cardiac: "not_established", stroke: "not_established", transplant: "none" };

export const EXAMPLES = [
  { id: "ordinary", label: "One condition, no organ diagnosis", values: { ...base, bmiDirect: "37", htn: "present" } },
  { id: "nephropathy", label: "Diabetic kidney disease, UACR not measured", values: { ...reviewed, bmiDirect: "41.5", htn: "present", glycemia: "t2d", microvascular: "present" } },
  { id: "ckd", label: "Chronic kidney disease, UACR not measured", values: { ...reviewed, bmiDirect: "36.2", htn: "present", ckd: "present" } },
  { id: "kidneyGraft", label: "Functioning kidney transplant", values: { ...reviewed, bmiDirect: "34.8", htn: "present", transplant: "kidney", graft: "functioning",
    dialysis: "maintenance", dialysisRecency: "beyond", dialysisDays: "900", recovery: "unknown" } },
  { id: "liverGraft", label: "Functioning liver transplant", values: { ...reviewed, bmiDirect: "37", htn: "present", transplant: "liver", graft: "functioning" } },
  { id: "dialysis", label: "Current maintenance dialysis", values: { ...reviewed, bmiDirect: "46", htn: "present", glycemia: "t2d", microvascular: "unknown",
    dialysis: "maintenance", dialysisRecency: "within", dialysisDays: "3" } },
  { id: "pastDialysis", label: "Past maintenance dialysis, recovery not shown", values: { ...reviewed, bmiDirect: "39", htn: "present",
    dialysis: "maintenance", dialysisRecency: "beyond", dialysisDays: "120", recovery: "unknown" } },
  { id: "graftUnknown", label: "Heart transplant, function unknown", values: { ...reviewed, bmiDirect: "38.4", lipids: "present", transplant: "heart", graft: "unknown" } },
];
