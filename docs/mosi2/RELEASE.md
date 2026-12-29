# Release status: 0.2.1

| Identity | Value |
|---|---|
| Software version | 0.2.1 |
| Scientific version | MOSI 2.0, amended v2.12 (rules as written in the work orders) |
| Staging architecture | AMENDED_ALT_A |
| Reference fixtures | `scripts/mosi2/reference.py`, seed 20260 |

## Readiness

| Component | Source available | Source verified | Release approval | Implemented | Parity with study code | Enabled |
|---|---|---|---|---|---|---|
| M, O and stage rules | Work order text | No accepted file to compare | Yes | Yes | Not performed | Yes |
| Si evidence routes | Work order text | No accepted file to compare | Yes | Yes | Not performed | Yes |
| Endpoint list, EQ01 to EQ17 | Work order text | No accepted file to compare | Yes | Yes | – | Shown as information |
| Models EQ01 to EQ17 | Not released to this repository | No | No | Engine only | Not performed | No |
| Performance results | Not released to this repository | No | No | No | – | No |

**Approval.** On 2026-12-29 the project owner, asked directly, approved for release in this public repository:

- the staging rules and the 17-endpoint list (0.1.0)
- the detailed Si criteria: persistent UACR of 30 mg/g or above with documented type 2 diabetes, the persistent eGFR rules below 60 and below 15, the dialysis recovery rule, and current non-kidney transplant failure as Si3 (0.2.0)
- Stage III or IV when maintenance dialysis is more than 45 days old and recovery is not shown (0.2.0), with the explanation wording used since 0.2.1
- merging and deploying the software update once its checks pass (0.2.1)

This approval covers the research-site criteria and the software update. It does not establish institutional clinical-use clearance, waive disclosure restrictions, or authorize publishing private manuscripts, patient data, suppressed counts, model coefficients, donor pools, internal reports or unrelated research assets.

No separate institutional approval document was supplied or reviewed.

**Fonts.** Plus Jakarta Sans, SIL Open Font License, copied unchanged from Original MOSI. No institutional logos are used.

## Tests

Each row is a different kind of evidence. One does not stand in for another.

| Kind of evidence | Result |
|---|---|
| **Rule tests** (staging, answers, numbers, reports, release checks) | 115 of 115 passed |
| Stage table against a separately written Python program | 340 of 340 combinations matched |
| Evidence cases against the same program | 1,764 of 1,764 matched |
| **Synthetic math:** scoring engine against high-precision Python, invented coefficients | 200 of 200 cases within 1e-10 |
| **Parity with the study's own engine** | Not performed. Results received for 0 of 16 comparable fictional cases. Five more cover answers that exist only in this tool. |
| **Browser, Chromium:** keyboard, touch, privacy, numbers, layout, print, copy, 200% text | 46 of 46 passed |
| **Accessibility, Chromium:** axe at seven widths from 320 to 1440 px, light and dark | 14 of 14 passed, no violations |
| **Browser, Firefox and WebKit:** the same tests | 43 of 43 passed in each. Three more need Chromium and were skipped: clipboard reading and two PDF checks. |
| **Accessibility, Firefox and WebKit:** the same axe tests | 14 of 14 passed in each, no violations |
| **Clinical or external validation** | Not performed |

These results show that the software follows the written rules. WebKit automation is not Safari on a real device. No screen reader or manual assistive-technology test has been done.

## Original MOSI baseline

`SoRRad/MOSI-System` was read at commit `c707e73a754fc50ffa4aeacbdaaebdfa9b51dc0e` and was not changed. Its 11 example tests passed.

| File | SHA-256 |
|---|---|
| `index.html` | `c307e545a54f1ca3ad499cdb3b3d7e335871210292724cb6feb554ea42276662` |
| `src/mosi-core.js` | `4a8bfacb7759e2e59fde06182affc614c5f6f0b517d5762715dbf849b3a9b7a6` |

## Deployment

A push to `main` runs the tests, then publishes `dist/`. The build copies only the files listed in `scripts/mosi2/build.mjs`. The live `release-manifest.json` records versions, commit and file hashes.

## Rollback

Revert the merge commit on `main` through a pull request; the workflow then publishes the earlier version. Original MOSI is deployed from its own repository and is unaffected.
