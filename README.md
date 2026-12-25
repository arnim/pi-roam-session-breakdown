# Session Breakdown

See which days used the most tokens in Pi Roam, which models did the work, and which sessions to revisit. Open **Session Breakdown** from the command palette with <kbd>⌘</kbd> + <kbd>K</kbd> or <kbd>Ctrl</kbd> + <kbd>K</kbd>.

[Install](#install) · [Explore the dashboard](#explore-the-dashboard) · [Counting rules](#counting-rules) · [Privacy](#privacy) · [License](#credits-and-license)

![90-day token calendar with daily squares sized by usage and a three-model breakdown](docs/screenshots/overview.png)

*Both screenshots use the real dashboard with synthetic activity. No personal session data is shown.*

## Install

This is a plugin for **Pi Roam**, not the Pi CLI. It needs no separate API key or analytics service.

1. Clone or download this repository to the machine running Pi Roam. Unzip it if necessary.
2. From the directory containing `plugin.json`, run:

   ```sh
   pi-roam plugin install "$PWD"
   ```

3. Open the command palette and select **Session Breakdown**. Use **Refresh** to read a new snapshot.

> [!IMPORTANT]
> Tested with **Pi Roam 1.10.0**. Historical usage comes from Pi Roam’s private local storage format, not a stable history API. The plugin checks the format and flags incompatible stores. See [Storage compatibility](COMPATIBILITY.md) before upgrading.

## Explore the dashboard

**Find a busy day.** Choose 7, 30 or 90 days, then select **Active sessions**, **Replies**, **Tokens** or **Est. cost**. Square area is proportional to the daily value. The busiest day fills its cell. Color blends the models used that day, weighted by the selected metric.

**Compare providers.** The same model is grouped across providers by default. Check **Split by provider** or press <kbd>P</kbd> to separate them. Filter by project or turn off **Include subagents** to see how the picture changes.

**Reopen a session.** Select a day to narrow the session list. Click any row to close the dashboard and open that session in Pi Roam, just like the sidebar. Reopening the dashboard on the same page restores your filters.

### When does activity peak?

Choose **Breakdown → Time of day** for a 24-hour curve. Hover or tap to inspect an hour. The chart covers the full range even when the session list shows a single day. In this example, the busiest hour is 10:00–11:00, and the four sessions below are from June 25.

![Average replies per hour with a morning peak and four fictional sessions for the selected day](docs/screenshots/hourly.png)

The other breakdowns group activity by **model**, **project**, **weekday** or **agent** (main versus subagent).

## Counting rules

| Metric | What counts |
| --- | --- |
| Active sessions | Distinct parent sessions with at least one assistant reply in the interval. A session can appear on multiple days or in multiple groups, so group counts need not add up to the overall total. |
| Replies | Committed assistant messages, including tool calls. User prompts and tool results are excluded. Inherited fork history is not replayed. |
| Tokens | Input + output + cache reads + cache writes. Reasoning tokens are already part of output. |
| Cache hit rate | Cache reads divided by all prompt tokens (input + cache reads + cache writes). Writes are not hits. With no prompt tokens, the rate is unavailable. |
| Estimated cost | Recorded provider totals or catalog estimates in USD, not a subscription bill. Unpriced replies contribute zero and trigger a warning. |

Dates use the reply timestamp in your browser’s local time zone, not the session start date. Hourly averages include inactive days and today so far. Projects reflect current session placement.

The plugin compares reply totals with Pi Roam’s usage ledger per conversation, provider and model. If the totals differ, it warns rather than guessing when unassigned usage occurred. If no stores can be read, it shows a status message instead of a zero total.

## Privacy

- **Local and read-only.** The plugin reads local Pi Roam worker stores on demand. It does not import CLI logs, call a model or send telemetry to an external service.
- **Access is checked on every load.** Only signed-in people can request a dashboard. Archived, removed and inaccessible sessions are excluded, as are remote-only stores.
- **Metadata is still sensitive.** The browser receives session titles and IDs, project names and IDs, and reply-level usage metadata for readable sessions. Date filters run in the browser. The plugin does not return or cache transcript bodies. Review screenshots before sharing them.

## Development

The tested host uses Node.js 26.15.1 and Pi Roam 1.10.0. The exact development dependency is not available from the public npm registry. To run the suite, provision the matching Pi Roam SDK from a local release first. This limitation concerns development, not installing the folder into an existing compatible Pi Roam instance.

```sh
npm test
pi-roam plugin check .
```

See [Storage compatibility](COMPATIBILITY.md) for the adapter boundary, validation rules and upgrade checklist. The [screenshot generator](docs/screenshots.cjs) renders deterministic fixtures offline without importing the server or opening a session database. To regenerate the images, make `playwright` and `esbuild` available to Node and run `node docs/screenshots.cjs` with Google Chrome installed.

## Credits and license

Inspired by [Armin Ronacher’s `/session-breakdown` extension](https://github.com/mitsuhiko/agent-stuff/blob/0865c849befd2021490679f96a8dee58c84ac857/extensions/session-breakdown.ts) for the Pi CLI. Its activity calendar, time ranges and provider toggle informed the design. The original extension is [Apache-2.0 licensed](https://github.com/mitsuhiko/agent-stuff/blob/0865c849befd2021490679f96a8dee58c84ac857/LICENSE) and is not bundled here.

This independent Pi Roam implementation is available under the [MIT License](LICENSE).
