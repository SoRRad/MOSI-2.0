# Adding or updating a model

Everything in `mosi2/models/` is public as soon as it is pushed, including on a branch. Do steps 1 to 3 outside this repository.

1. **Verify the source.** Confirm the bundle's version and SHA-256 against the accepted manifest.
2. **Get public-release approval** for the exact file, and record who approved it, when and for what use.
3. **Check completeness:** intercept, coefficients at full precision, predictor units and levels, reference categories, order of preprocessing, winsorization bounds, spline knots and normalization, interactions, stage encoding, and whether shrinkage is already included.
4. **Add the model** to `APPROVED_MODELS`, keyed by equation ID. `tests/mosi2/fixtures/reference.json` holds a synthetic example of the format, and `validateModel` in `scoring.js` lists every check.
5. **Add independent reference predictions** from the study's own scorer, not from this code. Compare probabilities at full precision, aiming for an absolute error of 1e-10 or less. If the source has fewer digits, say so; do not loosen the limit to pass.
6. **Set `parityVerified: true`** only after step 5 passes.
7. **Change the version** in `describe.js` and `package.json`, and update the change log and release status.

A spline built on a scale the format cannot express needs an engine change and its own tests. Never approximate it.
