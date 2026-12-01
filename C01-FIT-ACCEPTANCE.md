# C01 — Real FIT integration acceptance

Runtime baseline: RC11, commit `9a416a66619218c019250b060805f8dbed37db9f`.

Status: one privately supplied real cycling FIT passed the local decoder and core analytics replay. The uploaded activity and detailed numerical report are private; neither is committed. This is not a claim of Garmin algorithm equivalence or a multi-device validation.

## Verification performed
- RC11 source excerpts copied into an offline Node environment and checked against the exact repository content (length and FNV-1a checksums for six blocks). Ran the actual local decoder, session normalization, movement stream, split calculations, chart data and SVG markup, grade calculations, and summary source selection.
- 98 sample-specific assertions passed: complete sample decode; session field precedence; time partition and all four split resolutions; NP evidence gates; ascent conservation; both chart axes, sample budgets, extrema, disconnected SVG paths; signed grade and coverage; immutable input.
- 302 synthetic cycling assertions re-run from the pinned source. The separate reusable runner below was checked against the exact RC11 module with a synthetic fixture (87 invariant checks).
- Independent ascent and NP estimates are not device values. No forced adjustment to Garmin. Rounded split cells may not sum to the rounded total.

## Repeat locally
Run from the repository folder with Node.js 18 or newer:
```sh
node cycling-analytics.test.cjs
node activity-storage.test.cjs
node fit-regression.cjs /private/path/activity.fit /private/path/report.json
```
Keep the FIT and report outside this public repo. The runner refuses to overwrite an existing report. Review any missing values and quality metadata; generic invariant checks cannot determine device ground truth. A private activity-specific expected-value comparison is a separate acceptance step.

## Remaining release gates
C02 measured performance; C03 persistence/cache/offline/error cases; C04 actual browser/mobile UI and official FIT SDK path; C05 version freeze. One flat ride cannot calibrate grade or elevation across all sensors, routes and device settings. Do not mark Stable yet. No runtime or schema changes in C01.
