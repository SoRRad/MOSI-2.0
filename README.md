# MOSI 2.0 Research Tool

A browser-based tool for obesity severity staging under MOSI 2.0. It is built to show treatment-specific research probabilities once approved model files are supplied.

**For research and methodological evaluation only. Not for clinical decision-making, treatment selection, or patient-care use.**

| | Status in 0.2.1 |
|---|---|
| Staging | Available, from documented diagnoses and optional laboratory evidence |
| Probability equations | 0 of 17 available. The study models have not been released for this public repository. |
| Explanations, limitations, printed and copied summary | Available |

- MOSI 2.0: https://sorrad.github.io/MOSI-2.0/
- Original MOSI, a separate calculator that this project does not change: https://sorrad.github.io/MOSI-System/

## Run locally

Requires Node.js 22 or later.

```bash
npm ci
npm start
```

Then open http://127.0.0.1:8080/MOSI-2.0/.

## Test

```bash
npm test
npx playwright install chromium
npm run test:browser
```

## Documentation

- [Specification](docs/mosi2/SPECIFICATION.md): rules, inputs, unknown evidence
- [Rule reconciliation](docs/mosi2/RULE_RECONCILIATION.md): source of each rule, and what is still needed
- [Release status](docs/mosi2/RELEASE.md): approvals, readiness, test results, deployment, rollback
- [Adding or updating a model](docs/mosi2/MODEL_UPDATE.md)
- [Change log](CHANGELOG.md)

## Privacy

Calculations run in the browser. The page does not send, save or log what is entered. Printing and copying happen only on request. It uses no cookies, analytics or third-party scripts. GitHub may keep ordinary access logs.

## License

No license has been granted for the code or the staging rules. The Plus Jakarta Sans font is covered by the SIL Open Font License in `mosi2/assets/fonts/`.
