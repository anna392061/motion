# C02 — Performance baseline (RC11)

Core runtime baseline: 9a416a66619218c019250b060805f8dbed37db9f; documentation baseline: 4bc05fc902f9c5f546da00751bf6cdfedbf78125.

**Status: baseline measured; release performance gate remains open.** No runtime or storage schema change. Do not claim mobile performance.

## Measured synthetic workloads

Linux, Node 22.16.0, AMD EPYC 9V74, 4 CPU quota, 4 GiB memory limit. Verified RC11 source blocks from C01, 4 warmups + 25 observations, milliseconds (median / p95). One-second synthetic records with all five sensor channels.

| Workload | Samples | Stream build | 5 km split on built stream | All 4 split sizes on built stream | Cold detail core | Warm elapsed chart generation |
|---|---:|---:|---:|---:|---:|---:|
| 2h | 7201 | 2.89 / 3.64 | 3.72 / 9.35 | 14.99 / 17.07 | 15.24 / 26.72 | 3.47 / 11.33 |
| 8h | 28801 | 18.38 / 33.16 | 15.70 / 28.04 | 63.54 / 74.71 | 80.57 / 108.66 | 15.42 / 30.27 |
| 12h | 43201 | 29.01 / 57.62 | 24.94 / 41.62 | 108.85 / 125.28 | 174.77 / 200.55 | 27.62 / 53.63 |

Cold detail core = clear analysis cache, summaryFields, five metric SVG strings and grade SVG. Excludes full app DOM, split-table markup, map, disk, network. Heap-used snapshots after detail and explicit GC showed retained deltas approx 4.92, 17.30, 27.18 MiB for 2/8/12h; after clearing the cache and GC, deltas approx 1.23, 3.99, 0.38 MiB. These are process heap differences, not peak memory, not browser RSS, not proof of absence of leaks. Output SVG markup stays around 26 KB for synthetic workloads. Serialized raw JSON excludes archived FIT; not actual disk usage.

Offline headless Chromium 144, viewport 390x844, 2 warmups + 10 observations, core detail plus SVG markup insertion and forced layout (not whole-page startup):

| Workload | Detail + layout median / p95 ms | Switch + layout median / p95 ms |
|---|---:|---:|
| 2h | 23.1 / 63.7 | 4.2 / 7.5 |
| 8h | 64.5 / 80.1 | 11.2 / 50.0 |
| 12h | 93.1 / 129.7 | 19.6 / 65.6 |

Small browser sample: p95 equals observed max under nearest-rank estimator. Browser is desktop Chromium with mobile viewport, not Safari/iPhone. Local HTTP navigation blocked by environment policy; offline document chart harness worked but no real IndexedDB-origin benchmark. Private FIT replay timing report remains local; no personal data committed.

## Startup inspection

- runtime.js hydrate waits for listSavedActivities (IndexedDB activities.getAll) before rendering; app.js render returns while loading. Full raw samples, routes and archived FIT base64 are included in each stored activity; startup cost therefore grows with archive size. No measured end-to-end startup latency.
- performance.js wrapper calls makeAlerts after hydrate; recentInsights repeatedly calls runList. Additional history scans may increase cost. No proof this is the current primary bottleneck.
- Map libraries lazy-load on route details; service worker navigation cached-hit network timeout 1.5 s. Actual deployment/offline/browser upgrade still unverified.

## Release gates and proposed follow-up

C02-A: measure genuine startup, storage reads, long tasks, heap and cache release on deployed Safari/PWA with local-only diagnostics. Proposed budgets, not established user requirements: warm initial usable screen <=1s, cold <=2s on reference phone under stated network/storage; interactive synchronous slices <50 ms where practical; long-detail work should yield to UI. Test 10/100/250+ synthetic full-record archives without affecting existing personal data.

C02-B: optimize measured long-detail bottleneck, e.g. avoid repeated chart scans and avoid blocking UI; benchmark numerical equivalence and compare before/after. Do not add a heavy dependency by default.

C02-C: if archive load is confirmed as bottleneck, design summary/detail separation and lazy detail reads with atomic, reversible migration and private backup. No production migration before explicit review and C03 storage tests. Review cross-tab, failure and offline consistency. Then repeat performance acceptance on device.

## Repeat

```sh
node --expose-gc performance-benchmark.cjs
node --expose-gc performance-benchmark.cjs /private/path/activity.fit > /private/path/performance.json
```

Runner uses the pinned repository's actual engine via fit-regression.cjs. Keep optional real FIT and output outside public repo. Benchmark timing varies with environment and JIT; compare same hardware, inputs, repetitions. Current C02 baseline was measured by equivalent local harness with source checks; reusable runner validated by syntax and a short synthetic smoke check. C03–C05 pending.
