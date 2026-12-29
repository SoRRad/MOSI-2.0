# Rule reconciliation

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

## Changes in 0.2.1

Source: the owner's source-alignment order of 2026-12-29.

| Topic | 0.2.0 | 0.2.1 | Why it changed |
|---|---|---|---|
| Type 1 diabetes alone | O point left open | No O point | The accepted definition excludes it |
| Another type of diabetes | O point left open, no way to settle it | Still open; prediabetes or the HbA1c criterion settles it | Unclear labels must not block a confirmed route |
| Dialysis unknown | Si0, Si2 or Si3, combined with other evidence | Same | Confirmed; now explained separately from known past dialysis |
| Failure of an unnamed organ | Si0, Si2 or Si3 | Same | Confirmed; the result now says why the organ matters |

The reference program gained 264 type 1 cases. The first 1,500 cases did not change.

## Interpretations made for the software

These settle cases the source does not spell out. Correct any that differ from the study.

1. A confirmed functioning kidney transplant settles dialysis recorded as more than 45 days before baseline. Dialysis within 45 days, or persistent eGFR below 15, still gives Si3.
2. If the transplanted organ is not specified, a functioning transplant leaves Si0 or Si2 possible, because it might be a kidney. Reported failure leaves Si0, Si2 or Si3 possible, because failure has to be shown for a specific organ.
3. “Unknown” for dialysis leaves Si0, Si2 or Si3 possible, because past maintenance dialysis without recovery is one of the possibilities.
4. The user confirms the study's repeated-HbA1c and graft-failure criteria. The tool does not work them out from raw values or codes.
5. Persistent eGFR below 15 and “recovery met” cannot both be entered.
6. The user confirms that multi-date criteria are met. Individual results and dates are not collected.

## Status of the seven open items

| Item | Status | What is known | What is still missing here |
|---|---|---|---|
| FIB-4 timing | Already specified | Most recent qualifying value in the 365 days before baseline, above 2.67 | – |
| Diabetes other than type 2 | Already specified | Type 1 alone excluded; no other type adds the point by itself | – |
| Baseline windows | Already specified | See [Specification](SPECIFICATION.md#evidence-windows) | The order of preference between primary and fallback surgical weights |
| Repeated HbA1c | Source detail not received | A separate accepted criterion with a type 1 exclusion | The exact rule: value bands, sample type and setting, distinct days, cutoff and diabetes types |
| Current graft failure | Source detail not received | Organ-specific code, active encounter within 180 days | The exact code list by organ, and the recovery and peri-transplant exclusions |
| Study-engine case results | Public asset not released | 16 comparable fictional cases, and 5 that exist only in this tool, are ready in `tests/mosi2/fixtures/study-cases.json` | The study engine's own results, with its revision and hash |
| Models EQ01 to EQ17 | Public asset not released | Format and checklist are ready in [Adding or updating a model](MODEL_UPDATE.md) | Released files and reference predictions |

No item needs a new scientific decision. The two missing source details affect automatic checking only. Staging works with the user's confirmation.

Study results must come from the study engine, never from this website or its Python reference. No patient rows are needed, de-identified or not.
