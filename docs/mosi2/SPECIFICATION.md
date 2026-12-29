# Specification

Staging architecture: `AMENDED_ALT_A`. Scientific version: MOSI 2.0, amended v2.12.

The rules come from the project owner's written work orders. [Rule reconciliation](RULE_RECONCILIATION.md) links each one to its source and lists what is still unconfirmed.

## How a result is made

Answers → evidence findings → M, O and Si → stage → which equations apply. The results panel, printed summary and copied text are all built from the same report.

| Path under `mosi2/` | Purpose |
|---|---|
| `assets/js/app/schema.js` | Every question: options, limits, visibility, role and help text. This is the input dictionary. |
| `assets/js/domain/validation.js`, `units.js` | Reads answers, converts units, finds contradictions |
| `assets/js/domain/evidence.js` | Turns answers into one finding per evidence route |
| `assets/js/domain/staging.js` | M, O, Si, stage and possible stages |
| `assets/js/domain/registry.js` | The 17 equations and their policies |
| `assets/js/domain/scoring.js` | Model checks and probability engine; contains no coefficients |
| `assets/js/reporting/report.js` | One report object, and its plain-text form |
| `assets/js/ui/`, `app/` | Page elements and behavior |
| `models/approved-models.js` | Approved model files; empty in this release |

## Stage

M1 to M5 start at BMI 30, 35, 40, 45 and 50, using the unrounded value. O counts hypertension, dyslipidemia, obstructive sleep apnea, and diabetes or prediabetes once each; O3 means three or four. The first matching rule applies:

1. Stage IV: Si3
2. Stage III: Si2, or Si1 with BMI ≥45 or O count ≥3
3. Stage I: Si0, BMI 30 to under 40, O count ≤1
4. Stage II: everything else in scope

The diabetes condition means documented type 2 diabetes or prediabetes, or the study's repeated-HbA1c criterion. Type 1 diabetes alone is excluded and adds nothing. Another type of diabetes is not counted as type 2 and leaves the point open until prediabetes or the HbA1c criterion is settled. Only documented type 2 diabetes opens the Si1 routes.

BMI below 30 or age under 18 is outside the scope.

## Si

The case tier is the highest across routes. An unknown answer leaves every tier it could support.

| Route | Finding | Tiers left possible |
|---|---|---|
| Diabetic kidney, eye or nerve disease | Documented, with documented type 2 diabetes | 1 |
| UACR ≥30 mg/g on ≥2 outpatient dates ≥90 days apart, no normal result between | Met, with documented type 2 diabetes | 1 |
| Chronic kidney disease, not on dialysis | Documented | 2 |
| Outpatient eGFR <60 on 2 dates ≥90 days apart, none ≥60 between | Met | 2 |
| Cirrhosis | Documented | 2 |
| FIB-4 | Above 2.67 | 2 |
| Coronary artery disease or heart failure | Documented | 2 |
| Stroke or TIA | Documented | 2 |
| Kidney-containing transplant | Functioning / failed / unknown | 2 / 3 / 2 or 3 |
| Other solid-organ transplant | Functioning / failed / unknown | 0 / 3 / 0 or 3 |
| Solid organ not specified | Functioning / failed or unknown | 0 or 2 / 0, 2 or 3 |
| Tissue, cornea, marrow or stem cells | Any | 0 |
| Outpatient eGFR <15 on 2 dates ≥90 days apart, latest ≤180 days before baseline, no recovery | Met | 3 |
| Maintenance dialysis | ≤45 days before baseline | 3 |
| | >45 days, recovery not shown | 2 or 3 |
| | >45 days, recovery criterion met | 0 |
| | >45 days, then a confirmed functioning kidney transplant | Set by the transplant: 2 |
| | Unknown whether there was any | 0, 2 or 3 |
| Only acute treatment, access surgery, planning or a single unspecified procedure | Any | 0 |

**Recovery criterion:** at least two outpatient eGFR values ≥20, at least 30 days apart, all more than 30 days after the last dialysis or kidney transplant. The second value can therefore be no earlier than day 61.

## Missing and unknown

| Situation | Effect |
|---|---|
| UACR, eGFR or FIB-4 not measured | Adds nothing. Listed as not measured, never as normal. |
| Diagnosis, dialysis or transplant answer is Unknown | Every stage still possible is worked out. If all agree, the stage is exact. |
| Required question unanswered | No result. Never read as “no”. |
| Contradictory answers | No result until corrected |

## Numbers

Every number field has three separate states:

| State | Example | Effect |
|---|---|---|
| Missing | Blank or spaces | A required field is listed as left to answer. An optional test is listed as not measured. |
| Invalid | `abc`, `120/80`, `120abc`, `-`, `.`, `1e`, `36,5`, `126 mmHg`, or outside the accepted range | Error at the field; the entry stays visible. A staging number blocks the stage. A prediction number blocks only the probability. |
| Valid | `120`, `120.5`, `.5`, `0` where zero is allowed | Used as entered |

The whole entry must be one plain decimal number with a period. Signs, exponents, commas and unit text are not accepted. The staging and scoring engines repeat the check, so they also refuse text, booleans, arrays, NaN and Infinity from any other caller. Limiting a valid value to a model's saved training bounds is a separate step inside the model.

## Past maintenance dialysis

When maintenance dialysis was more than 45 days before baseline, recovery is not shown and nothing else settles the case, there is no single stage. The possible stages are III and IV, however long ago it was, and no stage-dependent equation is calculated. The tool says:

> Stage III or IV — current dialysis status is unresolved. Maintenance dialysis was documented, but recent ongoing treatment or sustained recovery has not been established.

This is a rule for handling uncertain records. It has not been validated against outcomes.

It applies only to known maintenance dialysis. “Unknown” dialysis could mean none or acute treatment only (adds nothing), current maintenance (Si3), or past maintenance without shown recovery (Si2 or Si3). Each possibility is combined with the other evidence through the highest tier, so known injury is never lowered. These sets of possible stages are derived by this tool, not by the study.

## Evidence windows

Day 0 is the procedure date, or the first day of medication. It is never today's date.

| Evidence | Surgery | Medication |
|---|---|---|
| Coded diagnoses | Any time to day −1 | Any time to day 0 |
| Weight for BMI | −180 to −1 | −90 to 0 |
| FIB-4, most recent qualifying | −365 to −1 | −365 to 0 |
| Outpatient UACR | All history before the cutoff; no fixed look-back | Same |
| Current graft failure | Organ-specific code at an active encounter within 180 days | Same |
| Persistent eGFR, dialysis, recovery | Their own rules, above | Same |
| Blood pressure and prescriptions, for equations | −180 to −1 | −180 to 0 |
| Laboratory values and smoking, for equations | −365 to −1 | −365 to 0 |

The user confirms the windows; the tool collects no calendar dates. They describe which records qualify. They do not create separate stage rules: the same evidence gives the same stage whichever treatment is chosen.

## Equations

- An equation that uses the stage needs one exact stage. `stage_lin` is 0, 1, 2, 3 for Stages I to IV and is always computed from the staging result.
- Every predictor must be observed, inside its accepted range, and the case must be in the model's declared population.
- The one substitution is systolic blood pressure in EQ02, EQ04 and EQ06: 126 mmHg if it is missing, and reported. An invalid entry blocks the calculation.
- The user confirms that the evidence came before the chosen treatment. Changing treatment clears that confirmation.
- Tier 1 and Tier 2 are never swapped automatically.

Not offered: the 90-day dialysis sensitivity and the `ALT_B` architecture, because no approved implementation was supplied. The transplant sensitivity with a minimum of Stage II was not evaluable in the study and is described that way.
