# MOTION. Metrics Specification V1.0 — working baseline
Status: Personal RC5 B01 candidate; synthetic regression and independent real FIT window benchmark. Applies to current Web App. Portable semantics and fixtures, not a commitment to a commercial implementation or a claim of Garmin/Strava equivalence.

## Metric contracts
| Metric | Source and policy |
|---|---|
| Elapsed | Device session elapsed seconds, or recorded span with provenance; not moving time. |
| Timer | FIT session timer and start/stop reconciliation; no fabricated timer when absent. |
| Moving | Exclude recorded pauses and stationary intervals; estimate from corroborated samples with uncertainty checks. Strava is a reference, not an identical algorithm. |
| Moving speed | Effective distance km / moving seconds × 3600. 5/10/20/30 km splits share one stream. |
| Average power | Time-weighted moving power; recorded zero included, missing is not zero; 95% coverage gate. Device average remains separate if needed. |
| Cadence | Time-weighted positive cadence, known cadence coverage gate; not Garmin settings equivalence. |
| HR | Time-weighted moving valid positive HR with 95% coverage gate. |
| Elevation | Device activity ascent; split gain estimated from smoothed elevation, not necessarily conserved against device total. |
| Session NP | Prefer validated FIT session NP (0–5000 W); otherwise calculated moving NP with explicit source label. |
| Split NP | Independent 30-second rolling mean, fourth-power mean, fourth root. Reset windows at stops and pauses; minimum one complete window. Under 10 minutes: advisory only; TrainingPeaks cautions about short NP, especially under 10–20 min. |

## NP evidence policy (MOTION-specific, subject to real benchmark)
- Reliable timer required for calculated NP. Do not conflate device timer, elapsed and moving time.
- Missing endpoints, uncertain intervals, mixed pauses and gaps above 5 seconds invalidate the affected power intervals and reset actual windows; they do not automatically invalidate the entire bucket. For 3–5 seconds require corroborated movement, or corroborated slow pedalling. Previous valid power held across bounded interval; mark reconstructed power when interval exceeds one second. This is an approximation, not a Garmin-published reconstruction formula. Two valid endpoints cannot prove no sensor dropout in between.
- Require at least 95% NP-valid moving seconds and 90% complete rolling-window coverage, plus at least one valid 30-second window. Potential windows are counted separately per moving run; actual windows never cross invalid power. Thresholds are conservative MOTION policy, not vendor rules. Maintain missing-power safeguards; do not invent zero. A 30-second window never bridges a confirmed pause or stationary interval. Splits calculate their own windows, rather than inheriting prior split history. Short NP is not a training load recommendation.
- Preserve original FIT and quality metadata. Numerical cells have no approximation glyph; group limitations in helper text. Source label distinguishes device from computed NP.
- Strava Weighted Average Power is a distinct metric; do not treat it as Garmin NP.

## Verification
Synthetic constant and variable power (independent reference), 29/30/31 sec, 2–5 sec irregular, 6 sec gap, missing endpoints, pause discontinuity, valid zero, invalid device sentinel, device source priority. Existing conservation/storage tests retained. No raw real activity in repository.
Real benchmark pending: compare same original FIT against Garmin session NP, Strava moving time/speed, and corresponding exact lap boundaries where available. Record device mode, firmware, timer settings, zero inclusion and sampling histogram. Separate discrepancies in source, time basis, and numerical method. Do not claim exact vendor match without evidence.

## Public references
- https://developer.garmin.com/fit/articles/file-types/activity.html
- https://developer.garmin.com/fit/articles/cookbook/encoding_activity_files.html
- https://developer.garmin.com/fit/articles/cookbook/decoding_activity_files.html
- https://support.strava.com/en-us/articles/15401804-moving-time-speed-and-pace-calculations
- https://support.strava.com/en-us/articles/15402161-power
- https://www.trainingpeaks.com/coach-blog/normalized-power-how-coaches-use/
- https://help.trainingpeaks.com/hc/en-us/articles/204071804-Normalized-Power
- https://help.trainingpeaks.com/hc/en-us/articles/218243287-Why-is-my-normalized-power-lower-than-my-average-power
