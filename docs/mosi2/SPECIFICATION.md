# Specification

Staging architecture: `AMENDED_ALT_A`. Scientific version: MOSI 2.0, amended v2.12.

The rules come from the project owner's written work order. The accepted executable definitions and case fixtures have not been supplied, so parity with the study code has **not** been tested.

## Code map

| Path under `mosi2/` | Purpose |
|---|---|
| `assets/js/app/schema.js` | Every input question, its options, limits and visibility. This is the input dictionary. |
| `assets/js/domain/staging.js` | M, O, Si, stage and possible stages |
| `assets/js/domain/registry.js` | The 17 equations and their policies |
| `assets/js/domain/scoring.js` | Model checks and probability engine; contains no coefficients |
| `assets/js/domain/validation.js`, `units.js` | Input checks and unit conversion |
| `assets/js/reporting/`, `ui/`, `app/` | Wording, page elements, page behavior |
| `models/approved-models.js` | Approved model files; empty in this release |

## Stage

M1 to M5 start at BMI 30, 35, 40, 45 and 50, using the unrounded value. O counts hypertension, dyslipidemia, obstructive sleep apnea and dysglycemia once each; O3 means three or four. The first matching rule applies:

1. Stage IV: Si3
2. Stage III: Si2, or Si1 with BMI ≥45 or O count ≥3
3. Stage I: Si0, BMI 30 to under 40, O count ≤1
4. Stage II: everything else in scope

## Si routes

Each route gives the tiers its evidence leaves possible. The case tier is the highest across routes, worked out for every combination.

| Route | Evidence | Tiers left possible |
|---|---|---|
| Reviewer | Tier assigned / unknown or conflicting | That tier / 0–3 |
| Reviewer, with confirmed positive UACR | Unknown or conflicting | 1–3 |
| UACR | Reviewed / unmeasured or conflicting | 0 / 0–2 |
| FIB-4 | >2.67 / ≤2.67 / not available | 2 / 0 / 0 or 2 |
| Persistent eGFR <15 | Established / not established / single value, unknown or conflicting | 3 / 0 / 0 or 3 |
| Maintenance dialysis | Active within 45 days, no conflicting recovery evidence | 3 |
| | Outside 45 days or activity unknown, without sustained recovery | 0 or 3 |
| | Outside 45 days or activity unknown, with sustained recovery | 0 |
| | Within 45 days, but recovery is recorded as sustained or conflicting | 0 or 3 |
| Other dialysis evidence | Acute only / generic procedure, unknown or conflicting | 0 / 0 or 3 |
| Kidney-containing transplant | Functioning / failed / function unresolved | 2 / 3 / 2 or 3 |
| Non-kidney solid organ | Functioning / failed or function unresolved | 0 / 0–3 |
| Unknown organ | Functioning / otherwise | 0 or 2 / 0–3 |
| Tissue, cornea, marrow | Any | 0 |
| Transplant history | Unknown or conflicting | 0–3 |

If it is uncertain whether a transplant came before baseline, 0 is also possible. A confirmed positive UACR must be reflected in the reviewer's tier, so it cannot be combined with Si0.

Recorded but never used for the stage: acute episodes alongside maintenance dialysis, and rejection, infection or waitlisting.

## Missing inputs

- Unanswered questions block the calculation. None is read as absent.
- If all remaining combinations agree, the stage is exact. Otherwise every possible stage is shown.
- An equation that uses the stage is not scored unless the stage is exact.
- Every model predictor must be observed. The one exception is systolic blood pressure in EQ02, EQ04 and EQ06, where 126 mmHg is used and disclosed.

## Choices to confirm against the accepted definitions

These fill gaps in the supplied text. Each is conservative, but none is confirmed.

1. Day 45 counts as inside the dialysis window.
2. Unmeasured UACR leaves both Si1 and Si2 possible, because its tier was not supplied.
3. An unavailable FIB-4 leaves Si2 possible.
4. The tier for current non-kidney graft failure was not supplied, so it stays unresolved.
5. Dialysis that ended before a functioning kidney transplant stays unresolved unless sustained recovery is recorded.
6. “Adult” has no age limits, because the study's exact range was not supplied.
7. The exact baseline evidence windows were not supplied; the form describes them in general terms.
8. A kidney graft marked functioning together with established persistent eGFR below 15 gives Stage IV through the eGFR rule. The owner may prefer to treat that pair as conflicting evidence.

Not offered: the 90-day dialysis sensitivity and the `ALT_B` architecture, because no approved implementation was supplied.
