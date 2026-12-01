# C02-B2 — First-open computation optimization (RC14)

Baseline RC13: d1679cac7003ce0dd78f5d03efc21744e5ba7235.

Changes:
- Fuse moving-time projection with raw sensor chart preparation, preserving source-run boundaries, missing samples, projected run IDs, extrema and original elapsed-mode behavior; remove intermediate full-resolution chart array.
- Reuse split boundary scratch array, generate already ordered cuts rather than sorting each interval. Preserve exact fractional split arithmetic.
- Grade computes the identical symmetric five-point median only at requested window endpoint neighbors, instead of materializing a full smoothed series. Retain original ascent and stream construction: an experimental change to these showed no clear gain and was reverted.
- Existing compact display cache and invalidation lifecycle unchanged. No data migration, new dependencies, or new metric semantics. No web worker or cooperative task slicing introduced.

Verification: final candidate compared with RC13 on 30 synthetic fixtures (29 to 43,200 intervals; continuous, stationary, highly fragmented, intermittent missing sensors, out-of-order samples). 840 exact JSON/SVG comparisons passed, including movement stream, four split lengths, five channels on both axes, grade and summary. 317 cycling, 18 mock storage, 17 diagnostic assertions passed on branch readback. Shell asset references and JS syntax checked.

Same constrained V8 environment, Date.now wall-clock timing, 3 warmups, 11 interleaved observations per version. Cold detail core = clear cache, summary, five moving chart strings, grade string. No browser layout or map. Synthetic 1 Hz data.

| Hours | Samples | RC13 median / max ms | RC14 median / max ms |
|---|---:|---:|---:|
| 2 | 7201 | 121 / 142 | 115 / 130 |
| 8 | 28801 | 532 / 582 | 454 / 523 |
| 12 | 43201 | 808 / 863 | 712 / 812 |

Relative improvement only; timings cannot be compared directly to previous Node/Chromium baselines. Long synchronous computation remains. No claim of eliminating main-thread long tasks or measuring true mobile performance. No private FIT replay performed on RC14.

Next: collect opt-in real-device diagnostics; assess whether first-open still requires off-main-thread or staged rendering. C02-C storage architecture assessment may proceed read-only; no production migration without evidence, rollback design, and storage regression. C03–C05 and deployed browser/mobile acceptance remain open.
