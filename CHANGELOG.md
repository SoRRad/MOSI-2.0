# Change log

## 0.2.1

The scientific version is unchanged. One staging answer changed, to match the accepted definition: type 1 diabetes alone adds no O point. It used to leave that point open.

- A number that cannot be used is never treated as a missing one. The parser, form, staging engine and scoring engine now each keep missing, invalid and valid apart, so an unusable blood pressure can no longer reach the 126 mmHg fallback by any route.
- Staging itself refuses unusable numbers, unlisted answers and contradictions, and an uncertain case has no single stage value.
- Past maintenance dialysis with unresolved current status is explained in one agreed sentence for Stage III or IV. New fictional example.
- Failure of an unnamed transplanted organ now explains why the organ matters. Unknown dialysis is explained separately from known past dialysis.
- Help and “How it works” give the study’s evidence windows, such as the year before baseline for FIB-4.
- Shorter result panel that fits a laptop screen, with full evidence one click away. Smaller header on phones.
- A note appears when hidden follow-up answers were cleared.
- Opening a second help panel no longer makes the page jump. At 200% text, wide tables scroll inside their own area.
- Printing no longer splits or overlaps table rows, and says when a report holds a stage only.
- Added a schema for handing over models and 21 fictional cases for a later comparison with the study engine.
- Every change is now also tested in Firefox and WebKit before it can be deployed.

## 0.2.0

- Si is worked out from documented evidence. The reviewer-assigned tier is gone.
- A documented diagnosis is enough on its own. Unmeasured UACR, eGFR and FIB-4 no longer widen the stage.
- UACR counts only with documented type 2 diabetes. Current failure of any transplanted solid organ is Si3.
- The result updates as you answer, says why, and links to the question that would settle an uncertain stage.
- Redesigned page with help on every clinical question, a copy button and a two-page printed summary.
- Stricter model file checks and a `stage_lin` term. All 17 equations are still off.

## 0.1.0

- First release: MOSI 2.0 staging with possible-stage results, methods, limitations and a printed research summary.
- Probability engine and registry for 17 equations. All are off until approved model files are supplied.
