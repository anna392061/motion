# C02-C1b2a — Canonical import and enrichment (RC17)

Baseline RC16 822645d12679ca562e163653d22611977c627962. No schema version change, no migration, no summary index activation.

## Implemented
- addActivity checks source/legacy fuzzy duplicate rules against canonical rows within the insertion transaction; uses add for new IDs, rejects a nonduplicate ID collision, fills missing allowed fields for duplicates. Publishes only after commit.
- Active v141 sync refresh, cycling FIT enrichment and running performance enrichment use a canonical detail merge. Snapshot before async fetch; check identity/type/date/source and reject changed replacement fields. Preserve unrelated canonical fields, including title, equipment, relationship metadata and unknown fields. Missing detail may be filled; nonempty existing detail from distinct known sources is not replaced. Empty arrays/null do not erase existing details. Reject conflicting archived FIT bytes, preserve existing archive if incoming refresh lacks it; malformed/downgraded raw bundle does not replace valid raw data. The policy is conservative and may require a deliberate future correction workflow.
- Running enrichment fills missing fields only. UI updates after committed changes. Existing fit/sync data calculation rules are unchanged.

## Verification
55 mock storage assertions (43 prior +12 new), 317 cycling and 17 diagnostic assertions; JS syntax and 20 local shell references checked on final runtime readback. Tests cover canonical duplicate detection, ID collision, stale raw replacement, archive preservation, raw downgrade, empty arrays, different source, missing target and transaction abort. No real IndexedDB transaction, real FIT replay, end-to-end sync or Safari test. No private records committed.

## Remaining risks
Full-row scan for duplicate detection increases cost of imports on large archives until summary/index work. Snapshot and field comparisons use JSON-compatible data, not a durable revision mechanism. Full current records still resident. Legacy whole-record writers remain in fallback paths and backup restore, and cannot be considered safe against all concurrent updates. Active sync import and optional strength linking remain separate transactions. Original archived FIT byte differences are intentionally rejected, not automatically reconciled. No claim of full cross-tab safety, performance improvement or stable release.

Next C02-C1b2b: exact-ID backup restore against current canonical rows with validated reciprocal relationship reconciliation, then audit remaining active writers and test on isolated browser database. Actual migration requires explicit approval and verified backup.
