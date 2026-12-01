# C02-C1a — Repository boundary, scoped metadata updates, canonical backup

Baseline: RC14 da3c2026de2dd83ddc60db5829db1fdbbf72ebfa. Candidate RC15. No schema upgrade: IndexedDB motion-personal-v1 version 1, activities store remains canonical; state.manual still contains complete records. Summary index is not activated.

## Implemented
- readFullActivities/readFullActivity use the existing transaction abstraction, with explicit read failure rather than treating failure as an empty complete archive.
- patchActivityBatch reads canonical records inside the same readwrite transaction, checks expected scalar fields, modifies only allowlisted type/pace/speed/shoeId fields, supports explicit shoeId deletion, preserves every other field including unknown data, rejects missing rows, and commits the entire batch or none. Intentional scalar conflicts are rejected without marking the database broken. Storage failures still block writes. Identity is immutable; arbitrary raw detail replacement is not accepted by this API.
- patchVisibleActivities publishes intended fields only after commit; existing full objects and legacy UI references retained. Sport editing, shoe assignment and shoe removal now call this path. Type and linked-record guard fields are checked; derived pace/speed checks include source distance and minutes. Existing strength unlink-before-type-change flow retained.
- Final v141 exportData reads committed canonical archive, not state.manual. If storage is blocked or read fails, explicit confirmation for recovery-only memory export, recovery filename and message. No silent incomplete complete-backup file. Existing backup JSON format and gear/plan/strength fields preserved. Browser download after async read requires real Safari acceptance.

## Boundaries / risks
Not a complete repository migration. Scalar compare is not a durable revision token and cannot detect ABA (delete/reinsert with same fields). Legacy whole-record writers still exist (sync, enrichment, linking, delete, restore, duplicate merges) and can overwrite a stale snapshot. Full state remains resident. Gear settings still separate localStorage; cross-tab changes not fully coordinated. Only intended in-memory fields updated, so unrelated detail changes from a second writer may not be visible until reload. Do not enable lazy detail or v2 migration yet. No actual startup improvement claimed. No private data accessed or committed.

## Verification
30 storage assertions (18 original +12 new), 317 cycling, 17 diagnostics, 5 mocked backup flow checks: canonical archive, read failure recovery label, decline recovery, blocked recovery, empty valid archive. JS syntax and 20 local shell references checked on exact candidate readback. Storage test is an in-memory transaction simulation, not actual IndexedDB/browser proof; backup checks use extracted actual final function with mocked dependencies. No actual private archive replay, Pages or mobile/Safari download acceptance yet.

Next C02-C1b: migrate linked pair/delete operations, explicit sync/enrichment/restore merge semantics and stale whole-record writer review, with dedicated regression coverage. Then isolated real IndexedDB test and forward-compatible rollback build before schema change. Keep actual migration gated on user approval and verified private backup.
