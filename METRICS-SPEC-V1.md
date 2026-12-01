# MOTION. Metrics Specification V1.0 — working baseline
Status: Personal RC11 B07 candidate; synthetic regression and independent real FIT window benchmark. Applies to current Web App. Portable semantics and fixtures, not a commitment to a commercial implementation or a claim of Garmin/Strava equivalence.

## Metric contracts
| Metric | Source and policy |
|---|---|
| Elapsed | Device session elapsed seconds, or recorded span with provenance; not moving time. |
| Timer | FIT session timer and start/stop reconciliation; no fabricated timer when absent. |
| Moving | Exclude recorded pauses and stationary intervals; estimate from corroborated samples with uncertainty checks. Strava is a reference, not an identical algorithm. |
| Moving speed | Effective distance km / moving seconds × 3600. 5/10/20/30 km splits share one stream. |
| Average power | Time-weighted moving power; recorded zero included, missing is not zero; 95% coverage gate. Session display prefers valid device power; split/derived analysis remains time-weighted moving power. |
| Cadence | Session display prefers valid device cadence; split calculation is time-weighted positive cadence, known coverage gate. |
| HR | Session display prefers valid device HR; derived HR uses moving valid positive samples with 95% coverage gate. |
| Elevation | Device activity ascent; split gain estimated independently from run-local median smoothing and a provisional 0.5 m deadband; no forced reconciliation to device total. |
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

## B02 elevation policy
- Process only continuous moving intervals with two valid elevation endpoints, no mixed pause/unknown state, and timestamp gap <=10 s. Median of up to five samples, isolated per valid run. Reset anchor at pauses, gaps and missing elevation. Emit positive anchor crossings >=0.5 m, reset on negative crossings <=-0.5 m. Small residuals are not fabricated. Allocate an emitted rise to its crossing interval and proportionally if that interval crosses a split; all split resolutions share the same stream.
- Require >=95% elevation-valid moving time and distance per bucket; missing evidence is not zero. Partial coverage is labelled in metadata; complete coverage remains an estimate. Device ascent remains unchanged. This is not Garmin's algorithm.
- Local independent FIT analysis: 4,604 records with enhanced altitude; 0.4/0.5/0.8/1/3 m candidates produce 121/109/97.8/89/36 m; device 113 m. One mostly flat ride only, no broad calibration. No raw personal data committed. Test flat jitter, sustained slope, isolated spike, pause offset, missing coverage, split conservation.

## B03 source priority
- Session distance, elapsed, timer, average power, cadence, HR, NP, ascent and calories prefer validated FIT session values where available. Keep raw distance in metres, speed in m/s, time in seconds; convert only for display. Preserve valid zero, reject invalid sentinel values. Separate device timer/elapsed conflicts from derived moving metrics.
- Moving speed, moving time, stop time and arbitrary distance splits remain independently derived. Device total distance can differ from effective split distance; never stretch splits to match. Do not label legacy average speed as device speed. A source note groups fields by device, derived or legacy.
- Existing v2 records already contain original session distance, power, cadence and NP. New imports retain extra session fields (ascent, HR, calories, speed); older activity-level ascent/calories remain labelled historical unless source metadata is available. No automatic reimport or database schema change; no fabricated device provenance. Calculated ascent used if neither session nor historical ascent is available. Source selection is read-only.

## B04 chart sampling
- Cycling speed, power, cadence, heart rate and elevation charts read complete stored FIT sample columns when available, rather than previously decimated imported display series. Keep first/last and each index bucket's min/max in chronological order; <=380 points per metric, bounded output and linear pass for ordered input. Range uses full valid observed series, converted only for display. No synthetic points; valid zero power/speed/cadence retained.
- Legacy charts without raw samples use existing historical series, explicitly labelled historical sampling range; lost extrema cannot be recovered without original samples. No schema change or reimport. Running charts and metrics untouched. Chart time axis remains elapsed-record timestamps; discontinuity handling and moving axis deferred to B05/B06. Tests cover narrow peaks, dips, all five channels, 12h bounded output, source immutability and legacy fallback. Reference FIT screenshot reported 386 W maximum vs 340 W historical chart; synthetic test verifies exact preservation, actual browser validation pending.

## B05 chart discontinuities
- Assign run identifiers before chart sampling. Break at FIT timer state changes, missing or invalid values in the specific sensor channel, or raw timestamp gaps above 10 seconds. Preserve actual recorded zeros and observed paused samples in separate timer-state runs. No interpolation across missing observations; one sensor dropout does not erase other channels. The 10-second threshold is a provisional chart policy, not proof of a sensor dropout. Legacy series use max(10 seconds, three times median positive timestamp step), with historical limitations disclosed.
- Retain elapsed-record timestamp axis and full observed min/max. Keep run endpoints and global extrema within the 380-point budget where possible; highly fragmented records can omit runs, explicitly disclosed. SVG starts a new subpath for each run and uses dots for isolated observations. No changes to metric calculations, database or original FIT. Moving-time axis and grade visualization remain B06/B07 work.

## B06 chart time axes
- One activity-level control defaults to moving time. Five sensor charts share the accepted movement stream; grade remains distance-based. Original observed timestamps and run IDs are preserved in elapsed view. Moving view removes stationary and timer-paused durations without joining runs; actual samples at unambiguous moving interval endpoints are mapped, mixed/uncertain intervals retain calculated duration without invented sample positions. Range refers to selected view. Sensor gaps and valid zeros remain distinct.
- Unavailable/conflicting moving evidence disables moving mode. When device elapsed differs from observed span, label recorded span rather than invent edge timestamps. Switch replaces chart nodes and control only, without recreating the map or resetting split selection. No persistence changes. Tests cover pause/resume, stationary intervals, sensor gaps, fallback, shared duration and immutability.

## B07 grade estimation
- Use effective moving distance from the shared analysis stream, not raw cumulative-distance jumps through pauses. Within continuous elevation-valid runs use a symmetric median of up to five observations, shrinking symmetrically at edges; estimate signed average grade over complete fixed 100 m windows (increase by integer multiples for long activities, at most 600 windows). Require valid endpoints and uninterrupted observed movement, no distance gap >50 m, no unknown/paused or uncertain intervals; zero-distance intervals break the spatial baseline. A window crossing an invalid run is blank. Distances are along the device-recorded path, not horizontal surveyed distances, so grade is an estimate. No forced grade clipping, no vendor equivalence. Thresholds are provisional engineering choices.
- Show distance axis and symmetric percentage ticks including zero; disclose window length, observed grade range and valid-window coverage. Separate runs even at adjacent window boundaries; dots for isolated values. Short tail < one full window is not estimated. Unreliable timer/distance evidence suppresses grade. No change to B02 ascent algorithm, time axes, persistent records or other sports. Synthetic tests cover constant slopes, noise, missing altitude, pause offsets, spatial gaps, short windows, long routes and read-only behavior.
