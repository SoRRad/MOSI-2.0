# Working in this repository

- Public repository. Never commit patient data, manuscripts, internal paths, or model parameters without recorded release approval (`docs/mosi2/RELEASE.md`).
- Never invent or infer coefficients, Si criteria or performance figures. Original MOSI tables are not a source for MOSI 2.0.
- `domain/` stays free of DOM code. All page text goes through `el()`; no `innerHTML`.
- Entered values stay in memory: no storage, network calls, URL values or console output.
- New app files must be added to `PUBLIC_FILES` in `scripts/mosi2/build.mjs`.
- Stage explicit paths with git. Run `npm test` and `npm run test:browser` before pushing.
- Model changes follow `docs/mosi2/MODEL_UPDATE.md`.
