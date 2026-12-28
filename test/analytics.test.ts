import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
  computeView,
  escapeHtml,
  formatAxisValue,
  formatCurrency,
  formatHourlyReading,
  formatShort,
  formatValue,
  localMidnight,
  plural,
  prepareData,
  shiftDays,
} from "../src/analytics/analytics.ts";
import type { Snapshot } from "../contract.ts";

function sampleSnapshot(today: Date): Snapshot {
  const day0 = shiftDays(today, 0).getTime();
  const day1 = shiftDays(today, -1).getTime();
  const day2 = shiftDays(today, -2).getTime();
  return {
    failed: 0,
    unsupported: 0,
    differences: 0,
    toolCost: 0,
    backgroundCost: 0,
    backgroundTokens: 0,
    unpriced: 0,
    sessions: [
      {
        id: "00000000-0000-4000-8000-000000000001" as SessionId,
        title: "Older high-token session",
        project: "Zeta",
        projectId: "00000000-0000-4000-8000-aaaaaaaaaaaa",
        replies: [
          {
            at: day2 + 9 * 3600_000,
            provider: "anthropic",
            model: "claude-sonnet",
            agent: false,
            input: 500,
            output: 200,
            cacheRead: 300,
            cacheWrite: 0,
            cost: 0.05,
          },
          {
            at: day1 + 10 * 3600_000,
            provider: "openai",
            model: "gpt-5",
            agent: true,
            input: 100,
            output: 50,
            cacheRead: 50,
            cacheWrite: 0,
            cost: 0.01,
          },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000002" as SessionId,
        title: "Recent small session",
        project: "Alpha",
        projectId: "ffffffff-0000-4000-8000-bbbbbbbbbbbb",
        replies: [
          {
            at: day0 + 14 * 3600_000,
            provider: "anthropic",
            model: "claude-sonnet",
            agent: false,
            input: 50,
            output: 20,
            cacheRead: 30,
            cacheWrite: 0,
            cost: 0.002,
          },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000003" as SessionId,
        title: "Unassigned session",
        project: "No project",
        projectId: "",
        replies: [
          {
            at: day1 + 14 * 3600_000,
            provider: "azure",
            model: "gpt-5",
            agent: false,
            input: 200,
            output: 100,
            cacheRead: 0,
            cacheWrite: 0,
            cost: 0.02,
          },
        ],
      },
    ],
  };
}

test("prepareData sorts projects by display name with No project last", () => {
  const today = new Date(2026, 5, 28);
  const prepared = prepareData(sampleSnapshot(today));
  assert.deepEqual(prepared.projects, ["Alpha", "Zeta", "No project"]);
  assert.deepEqual(prepared.projectIds, [
    "ffffffff-0000-4000-8000-bbbbbbbbbbbb",
    "00000000-0000-4000-8000-aaaaaaaaaaaa",
    "",
  ]);
  assert.deepEqual(prepared.names, ["claude-sonnet", "gpt-5"]);
  assert.deepEqual(prepared.routes, [
    "claude-sonnet · anthropic",
    "gpt-5 · azure",
    "gpt-5 · openai",
  ]);
});

test("computeView sorts model and project breakdowns descending by metric", () => {
  const today = new Date(2026, 5, 28);
  const prepared = prepareData(sampleSnapshot(today));

  const byModel = computeView(prepared, {
    span: 7,
    metric: 2,
    today,
    projectIndex: -1,
    includeSubagents: true,
    splitProvider: false,
    groupBy: 0,
    selectedDay: null,
  });
  assert.deepEqual(
    byModel.breakdown.map((b) => [b.label, b.value]),
    [
      ["claude-sonnet", 1100],
      ["gpt-5", 500],
    ],
  );

  const byProject = computeView(prepared, {
    span: 7,
    metric: 2,
    today,
    projectIndex: -1,
    includeSubagents: true,
    splitProvider: false,
    groupBy: 1,
    selectedDay: null,
  });
  assert.deepEqual(
    byProject.breakdown.map((b) => [b.label, b.value]),
    [
      ["Zeta", 1200],
      ["No project", 300],
      ["Alpha", 100],
    ],
  );
});

test("computeView sorts sessions by latestAt for Active sessions and by metric otherwise", () => {
  const today = new Date(2026, 5, 28);
  const prepared = prepareData(sampleSnapshot(today));

  const activeOrder = computeView(prepared, {
    span: 7,
    metric: 0,
    today,
    projectIndex: -1,
    includeSubagents: true,
    splitProvider: false,
    groupBy: 0,
    selectedDay: null,
  });
  assert.deepEqual(
    activeOrder.selection.rows.map((r) => r.title),
    [
      "Recent small session",
      "Unassigned session",
      "Older high-token session",
    ],
  );

  const tokenOrder = computeView(prepared, {
    span: 7,
    metric: 2,
    today,
    projectIndex: -1,
    includeSubagents: true,
    splitProvider: false,
    groupBy: 0,
    selectedDay: null,
  });
  assert.deepEqual(
    tokenOrder.selection.rows.map((r) => r.title),
    [
      "Older high-token session",
      "Unassigned session",
      "Recent small session",
    ],
  );
});

test("computeView clamps stale selectedDay out of active span and filters subagents", () => {
  const today = new Date(2026, 5, 28);
  const prepared = prepareData(sampleSnapshot(today));
  const stale = localMidnight(shiftDays(today, -30));

  const view = computeView(prepared, {
    span: 7,
    metric: 1,
    today,
    projectIndex: -1,
    includeSubagents: false,
    splitProvider: true,
    groupBy: 3,
    selectedDay: stale,
  });
  assert.equal(view.selectedDay, null);
  assert.equal(view.totals[1], 3); // subagent reply excluded
  assert.equal(view.hourly[14], 2 / 7);
  assert.equal(view.hourly[9], 1 / 7);
  assert.equal(view.hourly[10], 0);
});

test("formatting, escaping, and pluralization helpers handle edge cases", () => {
  assert.equal(escapeHtml(`a & <b "c" 'd'>`), "a &amp; &lt;b &quot;c&quot; &#39;d&#39;&gt;");
  assert.equal(plural(1, "session"), "1 session");
  assert.equal(plural(2, "session"), "2 sessions");
  assert.equal(plural(1, "reply", "replies"), "1 reply");
  assert.equal(plural(3, "reply", "replies"), "3 replies");

  assert.equal(formatCurrency(0), "$0.00");
  assert.equal(formatCurrency(0.0025), "$0.0025");
  assert.equal(formatCurrency(1234.56), "$1,234.56");
  assert.equal(formatValue(1234.56, 3), "$1,234.56");
  assert.equal(formatShort(1500, 3), "$1.5K");

  assert.equal(formatAxisValue(0, 3, 0), "$0");
  assert.equal(formatAxisValue(0.002, 3, 0.004), "$0.002");
  assert.equal(formatAxisValue(0.5, 3, 0.5), "$0.50");
  assert.equal(formatHourlyReading(0.0025, 3), "$0.0025");
  assert.equal(formatHourlyReading(1.5, 3), "$1.50");
});
