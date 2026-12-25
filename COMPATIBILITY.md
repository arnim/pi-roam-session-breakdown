# Session storage compatibility

Pi Roam's public plugin APIs handle the command, sign-in identity, permissions, session location and navigation. Historical usage instead depends on private local worker storage. No migration or database repair runs here.

## Boundary

- `storage.ts`: discovers `workers/<session UUID>/store.sqlite` under the runtime data directory, skipping worker directories that do not have a database file yet. Returns lazy readers. Rejects symlinks and non-regular files, checks database/WAL signatures, opens read-only SQLite snapshots with a 1000ms `busy_timeout`, and caches only normalized results. Each discovery prunes entries for worker directories or stores that disappeared. Cache memory scales with the replies in previously read, still-discovered stores.
- `server.ts`: asks Pi Roam for the requesting person's read permission and live location **before** invoking a reader, even when the data is cached. Aborts reject immediately instead of returning partial counts, and store read failures are counted only after authorization succeeds. No SQL or filesystem layout here.
- `durable-v3.ts`: owns table names, required columns, JSON decoding and validation. The suffix denotes **Chord schema 3**, not a Pi Roam release. Tested with Pi Roam 1.10.0 and 1.11.0. Requires version 1 Durable entry/conversation records, single-message `pi.assistant` entries and version 1 `pi.usage` documents owned by `pi.harness.durable` with a single base revision per conversation. Fresh Chord v3 stores without Durable tables or `pi.usage` documents are treated as empty rather than unsupported. No inherited context traversal or transcript export.
- `usage.ts`: reconciles normalized counters by conversation and provider/model independently of SQLite. The dashboard receives only the fields in `contract.ts`.

## Failure policy

An unknown schema, missing required column, unsupported record version, incompatible assistant payload or unsupported ledger encoding skips that store entirely. The warning counts only incompatible stores encountered after authorization. Other read failures are reported separately. An empty installation and a set of unreadable stores produce distinct status messages, not zero totals. A readable store whose assistant usage exceeds the model ledger or is missing a ledger bucket retains its timestamped assistant data with a reconciliation warning. Non-reply model spend recorded directly in `pi.usage.models` (context compaction, prompt cache warming) and tool spend in `pi.usage.tools` have no per-reply timestamps and are reported separately as all-time totals, not discrepancies. Counters are never inferred from transcript text.

Structural checks cannot detect every semantic change. A moved worker root may look empty, and a renamed message kind may go unrecognized. Do not rely on the absence of warnings alone to certify a new release.

## Supporting a new layout

1. Check discovery paths, table and record versions, timestamp units, conversation ownership, token accounting and ledger revision semantics on a disposable installation.
2. Add synthetic fixtures for compatible and incompatible stores. Never commit user databases or real transcripts.
3. For an incompatible layout, add another decoder beside `durable-v3.ts` and dispatch on a verified schema in `storage.ts`. Do not guess layouts or silently fall back after a decoding failure. Reuse `reconcile` and return `SessionUsage`.
4. Run `npm run check`, `npm run typecheck`, and `npm test` with the matching development dependencies. Verify permissions, cache invalidation and ledger totals on the new runtime before documenting support.
