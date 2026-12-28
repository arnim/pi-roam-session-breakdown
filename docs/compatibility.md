# Session storage compatibility

Pi Roam's public plugin APIs handle the command, sign-in identity, permissions, session location and navigation. Historical usage instead depends on private local worker storage. No migration or database repair runs here.

## Boundary

- `src/storage/storage.ts`: discovers `workers/<session UUID>/store.sqlite` under the runtime data directory, skipping worker directories that do not have a database file yet. Returns lazy readers. Rejects symlinks and non-regular files, checks database/WAL signatures, opens read-only SQLite snapshots with a 1000ms `busy_timeout`, and caches only normalized results. Each discovery prunes entries for worker directories or stores that disappeared. Cache memory scales with the replies in previously read, still-discovered stores.
- `server.ts`: asks Pi Roam for the requesting person's read permission and live location **before** invoking a reader, even when the data is cached. Aborts reject immediately instead of returning partial counts, and store read failures are counted only after authorization succeeds. No SQL or filesystem layout here.
- `src/storage/durable.ts`: owns table names, required columns, JSON decoding and validation. Accepts only Chord schema 3 (Pi Roam 1.10/1.11) and 4 (1.12). The [reset](https://github.com/earendil-works/pi/commit/2f3ce54) changed the marker, not the usage fields read here. Both versions must pass the same structural checks. Requires version 1 Durable entry/conversation records, single-message `pi.assistant` entries and version 1 `pi.usage` documents owned by `pi.harness.durable` with a single base revision per conversation. Fresh stores without Durable tables or `pi.usage` documents are treated as empty rather than unsupported. No inherited context traversal or transcript export.
- `src/storage/usage.ts`: reconciles normalized counters by conversation and provider/model independently of SQLite. The dashboard receives only the fields in `contract.ts`.

## Why not use only the public API?

- Pi Roam 1.12 exports [`SessionSpend`](https://github.com/earendil-works/pi/blob/4ef85d70f25088f1a5bc494ac85abf617d18480a/apps/roam/plugins/sessions/contract.ts) from `@earendil-works/pi-roam/v1/sessions`. This Read-gated worker contract is ideal for a live per-agent cost panel. It includes archived subagents. A null snapshot means pending, not zero. Each conversation has cumulative dollar amounts by input/output/cache category and at most one latest prompt-bearing answer's entry ID and cost. Models and tools are summed together. Never add those totals to the calendar or to ledger costs.
- Worker `UsageDoc` / `UsageState` gives cumulative model and tool buckets, not dated events. `AgentConversation` can page earlier entries but would move transcript data and require worker access across sessions. Neither a live observer nor a per-day difference of cumulative snapshots backfills missed days. Don't wake every worker on refresh or import the sessions plugin's internal reporter.
- For history, keep `SessionSource` as the replacement boundary. SQLite projects metadata and usage out of stored assistant JSON; the database still reads those records, but message bodies don't enter the dashboard. Replace discovery and reading together when a caller-scoped history API can enumerate readable sessions without starting workers and return timestamped, conversation-owned usage (including subagent status, provider/model, token split and cost) plus separate model/tool ledgers. Recheck access on every load. Never use storage to bypass an API denial. Until then keep unknown layouts visibly unsupported and avoid a mandatory 1.12 import on older hosts.

## Failure policy

An unknown schema, missing required column, unsupported record version, incompatible assistant payload or unsupported ledger encoding skips that store entirely. The warning counts only incompatible stores encountered after authorization. Other read failures are reported separately. An empty installation and a set of unreadable stores produce distinct status messages, not zero totals. A readable store whose assistant usage exceeds the model ledger or is missing a ledger bucket retains its timestamped assistant data with a reconciliation warning. Non-reply model spend recorded directly in `pi.usage.models` (context compaction, prompt cache warming) and tool spend in `pi.usage.tools` have no per-reply timestamps and are reported separately as all-time totals, not discrepancies. Counters are never inferred from transcript text.

Structural checks cannot detect every semantic change. A moved worker root may look empty, and a renamed message kind may go unrecognized. Do not rely on the absence of warnings alone to certify a new release.

## Supporting a new layout

1. Check discovery paths, table and record versions, timestamp units, conversation ownership, token accounting and ledger revision semantics on a disposable installation.
2. Add synthetic fixtures for compatible and incompatible stores. Never commit user databases or real transcripts.
3. For an incompatible layout, add another decoder beside `src/storage/durable.ts` and dispatch on a verified schema in `src/storage/storage.ts`. Do not guess layouts or silently fall back after a decoding failure. Reuse `reconcile` and return `SessionUsage`.
4. Run `npm run check`, `npm run typecheck`, and `npm test` with the matching development dependencies. Verify permissions, cache invalidation and ledger totals on the new runtime before documenting support.
