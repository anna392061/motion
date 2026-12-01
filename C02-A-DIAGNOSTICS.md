# C02-A — Opt-in local performance diagnostics

Runtime: MOTION. Personal V1.4.12 RC12. No schema migration or metric algorithm change.

## How to collect a report
1. Open Settings (gear icon), find 性能诊断 · 本地, tap 开启.
2. Reload or reopen the same Safari/PWA instance. The opt-in flag persists; timing observations start fresh on each page load.
3. Let the overview load; open a cycling activity; switch split length and moving/elapsed chart axis. Return to Settings.
4. Tap 导出诊断 JSON. Review the report locally before sharing. Stop recording and optionally clear it. Do not clear site data or export the activity backup for this test.

## Meaning of stages
- archive-read: listSavedActivities, including legacy snapshot access, IndexedDB open/read/transaction and result delivery; count = archive record count. Not pure disk read latency.
- first-render: synchronous render after archive retrieval; overview-render: synchronous overview HTML creation and insertion (nested within first-render if on overview).
- startup-ready: navigation-relative time at initial successful archive load and render completion, not actual visual paint.
- startup-frame-estimate: navigation-relative time after two animation frame callbacks on visible page; a paint opportunity, not proof of a usable screen.
- startup-insights: running alerts post-hydration, including an additional render when alerts exist.
- activity-detail: synchronous overlay creation and insertion, excludes deferred route/map network and paint.
- cycling-stream and cycling-splits: uncached stream build and split analysis, count = sample count.
- chart-axis-switch: chart HTML generation and DOM replacement, count = sample count; excludes later paint.
- long-task: PerformanceObserver duration only, when supported; Safari support varies. No attribution or resource URLs.

Stages overlap and are not additive. A single report does not establish p95 or a performance budget. Collect a few independent startup reports; compare like-for-like device/network/archive size. No actual iPhone/startup disk measurement has yet been obtained.

## Privacy and limits
Default disabled. Only boolean opt-in in localStorage; no activity identifiers, titles, exercise values, dates, routes, credentials, browser identifiers, raw event attribution or absolute timestamp. At most 120 in-memory observations; oldest are replaced and dropped count is reported. Clear/reload discards observations; stop keeps report until clear/reload. If storage access is denied, current-page opt-in is supported but won't persist. No network/telemetry; export only on explicit button action. Aggregate record/sample counts and timing may still be personal, so inspect report before sharing. Observer is disconnected on stop/clear. No additional dependencies or database modifications.

## Regression
```sh
node diagnostics.test.cjs
node cycling-analytics.test.cjs
node activity-storage.test.cjs
```
C02-B long-record optimization and C02-C archive load redesign remain open until measured on device; no production migration in this release.
