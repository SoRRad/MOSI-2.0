# Release status: 0.1.0

| Identity | Value |
|---|---|
| Software version | 0.1.0 |
| Scientific version | MOSI 2.0, amended v2.12 (rules as written in the work order) |
| Staging architecture | AMENDED_ALT_A |
| Reference fixtures | `scripts/mosi2/reference.py`, seed 20260 |

## Readiness

| Component | Source available | Source verified | Release approval | Implemented | Parity with study code | Enabled |
|---|---|---|---|---|---|---|
| M, O and stage rules | Work order text | No accepted file to compare | Yes | Yes | Not tested | Yes |
| Si routes listed in the specification | Work order text | No accepted file to compare | Yes | Yes | Not tested | Yes |
| Remaining Si criteria | No | No | – | Reviewer assigns the tier | – | Reviewer entry only |
| Endpoint list, EQ01 to EQ17 | Work order text | No accepted file to compare | Yes | Yes | – | Shown as information |
| Models EQ01 to EQ17 | No | No | No | Engine only | Not tested | No |
| Performance results | No | No | No | No | – | No |

**Approval.** On 2026-12-29 the project owner, asked directly, confirmed that the staging rules and the 17-endpoint list are approved for release in this public repository. No separate institutional approval document was supplied or reviewed.

**Fonts.** Plus Jakarta Sans, SIL Open Font License, copied unchanged from Original MOSI. No institutional logos are used.

## Tests

| Suite | Result |
|---|---|
| Unit, scientific and release | 26 of 26 passed |
| Browser (Chromium), including axe accessibility checks | 17 of 17 passed |
| Stage table against a separate Python program | 340 of 340 combinations matched |
| Scoring engine against 60-digit Python arithmetic, **synthetic model** | 200 of 200 cases; largest error 2.2e-16, limit 1e-10 |

These results show that the software follows the written rules. They are not clinical validation. Firefox, Safari and screen readers have not been tested.

## Original MOSI baseline

`SoRRad/MOSI-System` was read at commit `c707e73a754fc50ffa4aeacbdaaebdfa9b51dc0e` and was not changed. Its 11 example tests passed.

| File | SHA-256 |
|---|---|
| `index.html` | `c307e545a54f1ca3ad499cdb3b3d7e335871210292724cb6feb554ea42276662` |
| `src/mosi-core.js` | `4a8bfacb7759e2e59fde06182affc614c5f6f0b517d5762715dbf849b3a9b7a6` |

## Deployment

A push to `main` runs the tests, then publishes `dist/`. The build copies only the files listed in `scripts/mosi2/build.mjs`. The live `release-manifest.json` records versions, commit and file hashes.

First-time setup, by a repository admin: **Settings → Pages → Build and deployment → Source: GitHub Actions**, then re-run the workflow.

## Rollback

Revert the merge commit on `main` through a pull request; the workflow then publishes the earlier version. Original MOSI is deployed from its own repository and is unaffected.
