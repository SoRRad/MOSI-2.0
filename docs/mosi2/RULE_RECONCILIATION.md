# Rule reconciliation, 0.1.0 to 0.2.0

Source for every row: the owner's clinical-input work order of 2026-12-29, plus the owner's two answers on the same day. No accepted executable definition or case fixture from the study was available.

| Topic | 0.1.0 | 0.2.0 | Why it changed |
|---|---|---|---|
| Si tier | A reviewer typed it in | Worked out from evidence; no manual override | The work order supplied the criteria |
| Unmeasured UACR | Left Si0 to Si2 open | Adds nothing; listed as not measured | A missing optional test is not evidence |
| Unmeasured FIB-4 | Left Si0 or Si2 open | Adds nothing; listed as not measured | Same |
| UACR route | Any persistent elevation | Only with documented type 2 diabetes, Si1 | Route is specific to type 2 diabetes |
| Diabetic kidney, eye or nerve disease | Not asked | Si1 with documented type 2 diabetes, no UACR needed | A diagnosis is its own route |
| Chronic kidney disease, cirrhosis, heart disease, stroke | Not asked | Si2 from the documented diagnosis | Same |
| Persistent eGFR below 60 | Not asked | Si2 | Criterion supplied |
| Non-kidney transplant failure | Unresolved, Si0 to Si3 | Si3 | Owner approved |
| Non-kidney transplant, function unknown | Si0 to Si3 | Si0 or Si3 | Follows from the row above |
| Maintenance dialysis more than 45 days ago, recovery not shown | Si0 or Si3 | Si2 or Si3 | Owner chose “Stage III or IV” |
| Acute episode, rejection, infection, waitlisting | Recorded, unused | Removed; explained in help | They never affect the stage |
| `stage_lin` | Not supported | 0, 1, 2, 3 for Stages I to IV | Some equations use it |

Test expectations changed only for the rows above. The M, O and stage precedence rules did not change.

## Interpretations made for the software

These settle cases the source does not spell out. Correct any that differ from the study.

1. A confirmed functioning kidney transplant settles dialysis recorded as more than 45 days before baseline. Dialysis within 45 days, or persistent eGFR below 15, still gives Si3.
2. If the transplanted organ is not specified, a functioning transplant leaves Si0 or Si2 possible, because it might be a kidney. Reported failure leaves Si0, Si2 or Si3 possible, because failure has to be shown for a specific organ.
3. “Unknown” for dialysis leaves Si0, Si2 or Si3 possible, because past maintenance dialysis without recovery is one of the possibilities.
4. Another type of diabetes leaves the O point open.
5. Persistent eGFR below 15 and “recovery met” cannot both be entered.
6. The user confirms that multi-date criteria are met. Individual results and dates are not collected.

## Still needed from the study team

1. The time window that makes a FIB-4 result “recent”
2. The exact HbA1c ranges and dates behind the repeated-HbA1c criterion
3. The accepted window and codes for current transplant failure
4. Whether types of diabetes other than type 2 add the O point
5. The exact baseline evidence windows for surgery and medication
6. Case fixtures from the study's own staging code, for a parity check
7. For each of EQ01 to EQ17: the final model file, public-release approval and reference predictions
