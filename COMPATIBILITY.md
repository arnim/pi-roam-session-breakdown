# Session storage compatibility

Pi Roam's public plugin APIs handle the command, sign-in identity, permissions, session location and navigation. Historical usage instead depends on private local worker storage. No migration or database repair runs here.

## Boundary

- `storage.ts`: discovers `workers/<session UUID>/store.sqlite` under the runtime data directory. Returns lazy readers. Checks database/WAL signatures, opens read-only SQLite snapshots and caches only normalized results. Each discovery prunes entries for worker directories that disappeared. Cache memory scales with the replies in previously read, still-discovered stores.
- `server.ts`: asks Pi Roam for the requesting person's read permission and live location **before** invoking a reader, even when the data is cached. No SQL or filesystem layout here.
- `durable-v3.ts`: owns table names, required columns, JSON decoding and validation. The suffix denotes **Chord schema 3**, not a Pi Roam release. Tested with Pi Roam 1.10.0. Requires version 1 Durable entry/conversation records, single-message `pi.assistant` entries and version 1 `pi.usage` documents with a single base revision per conversation. No inherited context traversal or transcript export.
- `usage.ts`: reconciles normalized counters by conversation and provider/model independently of SQLite. The dashboard receives only the fields in `contract.ts`.

## Failure policy

An unknown schema, missing required column, unsupported record version, incompatible assistant payload or unsupported ledger encoding skips that store entirely. The warning counts only incompatible stores encountered after authorization. Other read failures are reported separately. An empty installation and a set of unreadable stores produce distinct status messages, not zero totals. A readable store with missing model ledger totals or other model discrepancies retains its timestamped assistant data with a reconciliation warning. Tool costs have no per-reply timestamps and are reported separately as an all-time total, not a model discrepancy. Counters are never inferred from transcript text.

Structural checks cannot detect every semantic change. A moved worker root may look empty, and a renamed message kind may go unrecognized. Do not rely on the absence of warnings alone to certify a new release.

## Supporting a new layout

1. Check discovery paths, table and record versions, timestamp units, conversation ownership, token accounting and ledger revision semantics on a disposable installation.
2. Add synthetic fixtures for compatible and incompatible stores. Never commit user databases or real transcripts.
3. For an incompatible layout, add another decoder beside `durable-v3.ts` and dispatch on a verified schema in `storage.ts`. Do not guess layouts or silently fall back after a decoding failure. Reuse `reconcile` and return `SessionUsage`.
4. Run `npm test` and `pi-roam plugin check .` with the matching development dependencies. Verify permissions, cache invalidation and ledger totals on the new runtime before documenting support.
