# MOTION. 1.4.12-rc.1 · Release candidate

Date: 2026-12-01. Stable main remains 1.4.11. Candidate based on Stage 02-F (9c7fbd3cdf435603ff87e5c2ee6d9d40e5ef362c). No production deployment or data migration performed by this release preparation.

## Scope
- Moving-state evidence and missing-timer estimates; shared cycling stream; independent elapsed/timer/moving time; per-metric quality; bounded in-memory display cache.
- IndexedDB authoritative writes, atomic batches, legacy recovery export, scoped shell cache.
- Freeze feature development; no schema bump, new external dependencies or automatic legacy merge.

## Automated checks
- Cycling regression assertions: 181 passed.
- Mock storage assertions: 18 passed.
- JavaScript syntax and HTML/service-worker asset version consistency checked.
- These are source-level and simulated checks, not browser end-to-end, device measurements or real FIT comparison.

## Run locally on Mac (isolated origin)
Download the source of this branch, unzip, open Terminal in the directory containing index.html and run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765/index.html in a browser. This origin is separate from the production site. Use synthetic/sample records first. Local HTTP does not test the application's HTTPS-only service-worker registration. Do not clear production website data, remove the installed PWA, or overwrite a live backup. For iPhone PWA tests, deploy the candidate separately over HTTPS on a different origin, not merely a different path on the production origin (storage is origin-scoped). Candidate is not deployed as part of this task.

## Manual acceptance gates
1. Version shown in Settings: V1.4.12 RC1; overview, calendar, strength and settings load without error.
2. Import FIT/GPX/TCX; compare same real FIT against Garmin Connect and Strava. Use 31.96 km ride with stop if available. Validate 5/10/20/30 km, no false pause dilution, time conservation; explain differences rather than force equality.
3. Open long ride, change split lengths repeatedly, exit/reopen; verify responsiveness. Measure iPhone memory and responsiveness separately.
4. Running and shoe mileage; strength log save and Apple Watch linking/unlinking; tennis display; sync latest activity and repeat to verify no duplicate.
5. Export JSON, restore into separate test origin/profile, compare exact IDs, counts, notes, FIT archive, equipment and strength links; test duplicate restore. Test read/write denial, quota failure and legacy recovery export in disposable environment only.
6. HTTPS PWA install, offline shell reopening, update from old version using disposable test data, verify version and no data loss. Service worker must not cache private requests.
7. Confirm backup available before production update. Rollback application code does not automatically restore data; use verified backup if needed.

Release gates: real data benchmark, device/browser and storage tests, and explicit acceptance remain pending. Do not merge to main or deploy to existing production before acceptance.
