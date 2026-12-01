# C02-C1b1 — Canonical strength links and deletion (RC16)

Baseline RC15: 942b6a1aadbdc9c17f5eb8640aec183a5d2bf455. Version-1 activities store remains authoritative; no schema migration, summary index activation, new dependencies or algorithm changes.

## Changes
- Link/unlink read current canonical records inside the same readwrite transaction; update only link pointers, not stale copies of raw activity data. Link verifies identity/type/date/source and both expected pointer values, validates manual log and Watch source, rejects invalid pair. Unlink removes the selected manual pointer and a reciprocal Watch pointer only; missing partner is not recreated and unrelated pointer is not erased. UI pointer changes only after successful commit.
- Single activity deletion scans canonical records in one readwrite transaction to remove all incoming link references, including those not present in current memory, and delete only the selected target. Preserves other data and unknown fields; stale target relationship guard rejects. This deliberately uses getAll for rare explicit deletion; it can be costly in large archives.
- Display collapses only valid reciprocal same-date strength links; inconsistent/orphan links remain visible. Sport edit cannot set a linked record to another type without unlinking. Existing unlink then sport edit remains two transactions, not a single atomic conversion; if the second fails, the unlink may already have committed.
- Existing legacy whole-record writers (sync refresh, duplicate merge, enrichment, restore, etc.) remain; C02-C1b2 will migrate those separately. Scalar link guards are not durable revision tokens, cannot detect identical-value ABA, and do not implement complete cross-tab coordination. No migration approved.

## Verification
43 storage assertions (30 existing +13 new), 317 cycling, 17 diagnostics, 6 mocked actual display-function checks (valid pair, date/type mismatch, one-sided and orphan links, nonmutation). Pinned code syntax and 20 shell references checked. Simulated transaction failures, preservation of newer data, stale relationships, unlink/deletion, unknown fields and UI commit order covered. In-memory tests do not prove real IndexedDB transaction behavior or Safari compatibility. No real device or Pages verification; no private activity data accessed.

Next: C02-C1b2 canonical synchronization/duplicate/enrichment merges and exact-ID backup restore, with explicit merge policy and regression. Then isolated v2 browser migration/rollback testing; actual personal upgrade requires separate approval and verified private backup.
