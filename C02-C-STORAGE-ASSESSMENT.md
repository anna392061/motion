# C02-C — Archive storage assessment and migration design

Baseline: RC14, c806e3e45ac99dd71445e061107aee6c2e8c904b. Status: read-only source audit and synthetic prototype complete; **production storage migration not approved or implemented**. No runtime assets changed.

## 1. Findings grounded in RC14

The authoritative store is IndexedDB `motion-personal-v1`, version 1, `activities` keyed by id (runtime.js:31–84). hydrate() reads getAll() before the first useful overview render (runtime.js:85–95). The record includes both lightweight metadata and large fields: full cyclingRaw samples/route/events and archived FIT base64, routePoints/routeTimedPoints, distanceTimeSeries, sensor series, splits (v14.js:140–155; cycling-analytics.js:21–23). The startup archive read is instrumented in RC12+; no actual device report has been provided.

state.manual currently contains **full records**, not a summary list. Replacing it with summaries would break existing consumers and can cause destructive writes. Examples:
- app.js:44–45, overview/calendar/activityCard: date, type, minutes, distance, HR, duration, title, source, sets, ID.
- runtime.js:98–110: duplicate detection uses sourceKey, start/date, type, distance, minutes and presence of strength log. Duplicate enrichment copies full records; type editing currently saves a full spread copy.
- v14.js:45–46: shoe unassignment and assignment write full records. Shoe mileage needs distance, shoeId and run type.
- v141.js:8–70: linked strength records retain separate identities and both link pointers; composite view merges Watch metrics and series; pair writes are atomic. Strength-core.js last(id) depends on historical log sets to prefill loads. Keep strength logs available to existing history features until a dedicated history query replaces that dependency.
- performance.js:18, routeSamples, exactEffort, insightFor, makeAlerts and open: history comparisons need route/timed-distance details; defer detailed queries, do not mark unseen runs processed merely because summary data has no samples.
- cycling-analytics.js:685–704: refresh needs complete original record and optional archived FIT. Absence from a summary is not absence from storage.
- v141.js:260–294: current complete backup reads state.manual; restore merges full records by exact ID and commits batch. With summaries this must read the authoritative store, and failure must never produce a file labelled complete.
- Several existing paths mutate memory before commit (runtime.js route enrichment; v141.js sync merge; performance.js enrichment; strength-core.js finish rolls back on failure). Must audit/replace all writers before switching startup reads. No claim that current writers are fully safe.

## 2. Architecture decision

Prefer a derived summary index alongside the intact canonical full records, rather than immediately splitting/moving payloads into a new detail store.

Future proposed same-database schema v2:
- activities: current complete records, original IDs/fields retained including unknown fields, single source of truth.
- activitySummaries: keyed by ID, allowlisted scalar metadata, necessary strength logs, presence flags, revision token. No GPS, FIT/base64 or sensor arrays. Derivable index, not a replacement record.
- archiveMeta: index generation/readiness, durable monotonic revision allocation (or equivalent non-reusable generation tokens), migration progress. Do not reuse tokens after delete/reinsert. The prototype uses per-ID revision counters for simplicity; choose bounded durable counter in implementation.

Startup reads summaries only after an index consistency/readiness check; ordinary UI uses distinct summary DTOs (not full activity objects masquerading under the same name). Details use a per-ID repository query, with bounded transient cache and request generation token; closing/switching invalidates pending rendering. A linked strength detail loads both full records in one read transaction. Running performance loads needed data on explicit view, or deferred bounded tasks with complete evidence. Home must not eagerly load all raw data. Export explicitly reads complete authoritative records and preferences; keep motion-backup-v1 compatible. No routine write may save a summary as an activity.

All create/update/delete/link/unlink/restore operations must transact canonical row + summary + metadata together. Read current full row inside the write transaction and validate expected revision; apply explicit field patch/removal, preserving unknown fields, then derive index. For conflict, refresh and resolve rather than last-write-wins on stale whole objects. Use one transaction for linked pairs/batches. Update UI only after oncomplete. Handle errors with read-only protection and clear recovery options. Missing/invalid index = repair needed, not empty archive. Explicitly handle blocked/versionchange/multi-tab writes.

Alternatives considered: destructive field relocation (larger migration, rollback and backup risk); separate database/localStorage index (cross-database atomicity/coherency problem). Neither selected. This proposal adds a small amount of persistent index storage; it does not claim disk footprint reduction.

## 3. Offline synthetic reference model

Run `node storage-index-prototype.cjs`. This is a standalone in-memory reference model, not bundled by index.html or sw.js. Fixtures are synthetic: 40% cycling (4,604 samples, placeholder archived FIT string, duplicated GPS representations), 20% running, 20% strength, 20% tennis. JSON UTF-8 byte counts for ASCII fixtures; not actual IndexedDB disk size or measured startup time.

| Records | Full JSON bytes | Summary JSON bytes | Reduction in projected startup payload |
|---:|---:|---:|---:|
| 10 | 3201115 | 5277 | 99.835% |
| 100 | 32011321 | 53031 | 99.834% |
| 250 | 80028631 | 133071 | 99.834% |

21 deterministic assertions: field availability, shoe field and strength history, pair pointers, full export fidelity, detached snapshots, metadata patches preserving raw FIT and unknown fields, revisions and identity, atomic simulated failed pair write, delete/restore, stale token after reinsert, index rebuild. The model assumes JSON-compatible data and does not emulate structured clone, real transaction scheduling, quota, disk or browser lifecycle. It is not a production repository, and not proof of full UI compatibility.

## 4. Safe rollout gates

C02-C1 (preparation, no schema change): isolate repository API and summary/full DTOs behind existing full-read behavior; inventory every writer and reader, implement explicit patches, backup/restore completeness tests; collect RC14 device diagnostic report. This may be developed and tested in a separate branch without migrating user records.

C02-C2 (isolated browser verification): use dedicated synthetic database/origin (never personal archive). Build v2 upgrade with existing full store untouched, create derived stores in versionchange; mark index not ready until complete. Prefer bounded resumable batches with durable progress and writes disabled during build; ensure no old client can write concurrently. Validate exact ID sets, counts, projection equality, full record fingerprints including raw FIT; interruption resumes or discards/rebuilds index only. Test empty archive, malformed legacy row, quota/abort, duplicate/restore, delete/reinsert, linked pair, multiple tabs, blocked upgrade, old service worker, reload, offline and full export. Benchmark real IndexedDB read/render for 10/100/250+ fixture archives. Confirm Safari/iPhone compatibility; migration cost and additional disk need must be measured.

C02-C3 (explicitly approved personal rollout): private complete backup first, verify readable backup and count; prompt for closing other tabs/PWA instances. Keep original activities store; upgrade and build index under recovery-aware write lock. Switch only after validated ready state. On failure, retain canonical data and expose recovery/export; never silently clear data or regenerate activities from summaries.

Rollback: **RC14's hard-coded open(name,1) cannot open a version-2 database**. Do not tell user to revert the website to RC14 or delete IndexedDB. Prepare a forward-compatible rollback build before migration, using v2 open and canonical full-read path with consistent index writes or explicitly invalidated index/rebuild before re-enable. Retain existing full store and schema-compatible backup. Test rollback with writes made after upgrade, and stale cached shells. Downgrade to v1 only via explicit verified export/import into a separate fresh store if necessary, never delete first. No migration approved here.

## 5. Acceptance decision

There is a strong structural reason to reduce startup read payload. Actual startup/IDB timing, heap reduction and end-to-end interaction are still unmeasured. No production runtime changes in this assessment; app stays RC14. First obtain device diagnostics; continue repository boundary and isolated test work only. C03 stability and C04 phone acceptance remain required before Stable.
