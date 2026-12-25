# Session Breakdown

Open **Session Breakdown** in the command palette (⌘K / Ctrl+K). Select a day, range or project, switch metric, or press P to separate model providers. Click a session row to close the panel and open that session in place, like the sidebar. Refresh reads a new snapshot. The last filters survive closing the panel on the same page.

## Data and scope

Read-only local Pi Roam worker stores, not the CLI. People only; on every load the server checks the signed-in person's SessionAccess read tick and resolves the location before serving usage. Archived, removed and inaccessible sessions are omitted. No remote-only workers, billing API, or background collection. The dashboard is a snapshot, not a live subscription. Project names reflect current placement.

The SQLite adapter in storage.ts targets Pi Roam 1.10's internal Durable schema. Recheck it on upgrades. Only committed pi.assistant messages count; a tool call is a reply, its result is not. Scan each stored entry once, not context or inherited fork history. Owned conversations count as subagents. Count distinct parent session IDs per bucket. Time is the reply timestamp in browser local time. Each hourly mean includes zero days and today in progress. Input, output, cache read and cache write are summed once. Per-conversation, per-provider/model counters and costs are compared to pi.usage; discrepancies (including extra ledger-only usage) warn rather than assigning activity to guessed dates. Costs are not invoices. Unpriced replies contribute zero and trigger a warning.

The in-memory cache checks database and WAL signatures per store. No transcript text is returned or cached. Applying or restarting clears the cache. Read failures show a warning. A future schema or storage layout change may require updating this adapter.

## Development

Node 26, Pi Roam 1.10. Run `npm test` and `pi-roam plugin check .` from this folder. Install with `pi-roam plugin install "$PWD"`. Apply edits through Plugins → Apply.
