import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Snapshot } from "../../contract.ts";
import { cacheHitRate } from "./cache.ts";

export type Metric = 0 | 1 | 2 | 3;
export type GroupBy = 0 | 1 | 2 | 3 | 4;
export type Span = 7 | 30 | 90;

export type DashboardState = {
  span?: Span;
  metric?: Metric;
  selected?: number | null;
  expanded?: boolean;
  sub?: boolean;
  split?: boolean;
  group?: GroupBy;
  project?: string;
};

export const LABELS = [
  "Active sessions",
  "Replies",
  "Tokens",
  "Est. cost",
] as const;

export const SINGULAR_LABELS = [
  "active session",
  "reply",
  "token",
  "est. cost",
] as const;

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const AGENTS = ["Main", "Subagent"] as const;
export const SPANS: readonly Span[] = [7, 30, 90];

export type PreparedEvent = {
  readonly id: SessionId;
  readonly p: number;
  readonly model: number;
  readonly route: number;
  readonly agent: boolean;
  readonly at: number;
  readonly dayTs: number;
  readonly hour: number;
  readonly dow: number;
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly tokens: number;
  readonly cost: number;
};

export type PreparedData = {
  readonly sessions: ReadonlyMap<SessionId, Snapshot["sessions"][number]>;
  readonly names: readonly string[];
  readonly routes: readonly string[];
  readonly projectIds: readonly string[];
  readonly projects: readonly string[];
  readonly events: readonly PreparedEvent[];
};

export type ViewOptions = {
  readonly span: Span;
  readonly metric: Metric;
  readonly today: Date;
  readonly projectIndex: number; // -1 for all projects
  readonly includeSubagents: boolean;
  readonly splitProvider: boolean;
  readonly groupBy: GroupBy;
  readonly selectedDay: number | null;
};

export type DayBucket = {
  readonly d: Date;
  readonly dayTs: number;
  readonly value: number;
  readonly weights: readonly number[];
};

export type BreakdownItem = {
  readonly label: string;
  readonly value: number;
  readonly colorIndex: number | null;
  readonly percent: number;
};

export type SessionRow = {
  readonly id: SessionId;
  readonly title: string;
  readonly project: string;
  readonly replies: number;
  readonly tokens: number;
  readonly cost: number;
  readonly latestAt: number;
  readonly modelIndices: readonly number[];
};

export type ComputedView = {
  readonly first: Date;
  readonly today: Date;
  readonly selectedDay: number | null;
  readonly totals: readonly [number, number, number, number];
  readonly models: readonly string[];
  readonly days: readonly DayBucket[];
  readonly maxDayValue: number;
  readonly hourly: readonly number[];
  readonly breakdown: readonly BreakdownItem[];
  readonly selection: {
    readonly replies: number;
    readonly tokens: number;
    readonly cost: number;
    readonly sessionCount: number;
    readonly cacheHitRate: number | undefined;
    readonly rows: readonly SessionRow[];
  };
};

export function shiftDays(d: Date, offset: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
}

export function localMidnight(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function dayOfWeek(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function escapeHtml(s: string): string {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function plural(
  n: number,
  singular: string,
  pluralForm = singular + "s",
): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? singular : pluralForm}`;
}

export function formatCurrency(v: number, precise = false): string {
  if (v === 0) return "$0.00";
  const maxDigits = precise ? 6 : v > 0 && v < 0.01 ? 4 : 2;
  return v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDigits,
  });
}

export function formatValue(v: number, metric: Metric): string {
  return metric === 3 ? formatCurrency(v) : v.toLocaleString("en-US");
}

export function formatShort(v: number, metric: Metric): string {
  if (metric === 3) {
    return v >= 1000
      ? v.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
          notation: "compact",
          maximumFractionDigits: 2,
        })
      : formatCurrency(v);
  }
  return v.toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
}

export function formatAxisValue(
  v: number,
  metric: Metric,
  peak: number,
): string {
  if (metric === 3) {
    if (v === 0) return "$0";
    if (peak < 0.01) {
      return v.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 4,
      });
    }
    if (peak < 1) {
      return v.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 3,
      });
    }
    return v.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 2,
    });
  }
  return v.toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
}

export function formatHourlyReading(v: number, metric: Metric): string {
  if (metric === 3) {
    return v.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function routeOf(model: string, provider: string): string {
  return `${model} · ${provider}`;
}

export function prepareData(data: Snapshot): PreparedData {
  const sessions = new Map(data.sessions.map((s) => [s.id, s]));
  const nameSet = new Set<string>();
  const routeSet = new Set<string>();
  const projectMap = new Map<string, string>();

  for (const s of data.sessions) {
    if (!projectMap.has(s.projectId)) projectMap.set(s.projectId, s.project);
    for (const r of s.replies) {
      nameSet.add(r.model);
      routeSet.add(routeOf(r.model, r.provider));
    }
  }

  const names = [...nameSet].sort((a, b) => a.localeCompare(b));
  const routes = [...routeSet].sort((a, b) => a.localeCompare(b));
  const projectEntries = [...projectMap.entries()].sort(([idA, nameA], [idB, nameB]) => {
    if (idA === "" && idB !== "") return 1;
    if (idB === "" && idA !== "") return -1;
    return nameA.localeCompare(nameB) || idA.localeCompare(idB);
  });
  const projectIds = projectEntries.map(([id]) => id);
  const projects = projectEntries.map(([, name]) => name);

  const nameIndex = new Map(names.map((n, i) => [n, i]));
  const routeIndex = new Map(routes.map((r, i) => [r, i]));
  const projectIndex = new Map(projectIds.map((id, i) => [id, i]));

  const events: PreparedEvent[] = [];
  for (const s of data.sessions) {
    const p = projectIndex.get(s.projectId)!;
    for (const r of s.replies) {
      const t = new Date(r.at);
      events.push({
        id: s.id,
        p,
        model: nameIndex.get(r.model)!,
        route: routeIndex.get(routeOf(r.model, r.provider))!,
        agent: r.agent,
        at: r.at,
        dayTs: localMidnight(t),
        hour: t.getHours(),
        dow: dayOfWeek(t),
        input: r.input,
        output: r.output,
        cacheRead: r.cacheRead,
        cacheWrite: r.cacheWrite,
        tokens: r.input + r.output + r.cacheRead + r.cacheWrite,
        cost: r.cost,
      });
    }
  }

  return { sessions, names, routes, projectIds, projects, events };
}

type SessionAcc = {
  id: SessionId;
  p: number;
  replies: number;
  tokens: number;
  cost: number;
  latestAt: number;
  modelIndices: Set<number>;
};

export function computeView(
  prepared: PreparedData,
  options: ViewOptions,
): ComputedView {
  const {
    span,
    metric,
    projectIndex,
    includeSubagents,
    splitProvider,
    groupBy,
  } = options;
  const today = shiftDays(options.today, 0);
  const first = shiftDays(today, 1 - span);
  const firstTs = first.getTime();
  const endTs = shiftDays(today, 1).getTime();

  const models = splitProvider ? prepared.routes : prepared.names;
  const modelCount = models.length;

  const dayDates: Date[] = [];
  const dayTsList: number[] = [];
  const dayIndexByTs = new Map<number, number>();
  for (let i = 0; i < span; i++) {
    const d = shiftDays(first, i);
    const ts = d.getTime();
    dayDates.push(d);
    dayTsList.push(ts);
    dayIndexByTs.set(ts, i);
  }

  const selectedDay =
    options.selectedDay !== null && dayIndexByTs.has(options.selectedDay)
      ? options.selectedDay
      : null;

  const totalSessions = new Set<SessionId>();
  let totalReplies = 0;
  let totalTokens = 0;
  let totalCost = 0;

  const dayTotals = new Float64Array(span);
  const daySessionSets =
    metric === 0
      ? Array.from({ length: span }, () => new Set<SessionId>())
      : null;
  const dayModelTotals =
    metric !== 0 ? new Float64Array(span * modelCount) : null;
  const dayModelSessionSets =
    metric === 0
      ? Array.from({ length: span }, () => new Map<number, Set<SessionId>>())
      : null;

  const hourTotals = new Float64Array(24);
  const dayHourSessions =
    metric === 0 && groupBy === 3 ? new Map<number, Set<SessionId>>() : null;

  const breakdownKeys: readonly string[] =
    groupBy === 0
      ? models
      : groupBy === 1
        ? prepared.projects
        : groupBy === 2
          ? WEEKDAYS
          : groupBy === 4
            ? AGENTS
            : [];
  const breakdownTotals = new Float64Array(breakdownKeys.length);
  const breakdownSessionSets =
    metric === 0 && groupBy !== 3
      ? Array.from({ length: breakdownKeys.length }, () => new Set<SessionId>())
      : null;

  const sessionMap = new Map<SessionId, SessionAcc>();
  let selReplies = 0;
  let selTokens = 0;
  let selCost = 0;
  const selCacheRows: { input: number; cacheRead: number; cacheWrite: number }[] =
    [];

  for (const e of prepared.events) {
    if (e.at < firstTs || e.at >= endTs) continue;
    if (projectIndex >= 0 && e.p !== projectIndex) continue;
    if (!includeSubagents && e.agent) continue;

    const dIdx = dayIndexByTs.get(e.dayTs);
    if (dIdx === undefined) continue;

    const mIdx = splitProvider ? e.route : e.model;

    totalSessions.add(e.id);
    totalReplies++;
    totalTokens += e.tokens;
    totalCost += e.cost;

    if (metric === 0) {
      daySessionSets![dIdx]!.add(e.id);
      const perModel = dayModelSessionSets![dIdx]!;
      let set = perModel.get(mIdx);
      if (!set) {
        set = new Set();
        perModel.set(mIdx, set);
      }
      set.add(e.id);

      if (dayHourSessions) {
        const hk = dIdx * 24 + e.hour;
        let hset = dayHourSessions.get(hk);
        if (!hset) {
          hset = new Set();
          dayHourSessions.set(hk, hset);
        }
        hset.add(e.id);
      }

      if (breakdownSessionSets) {
        const bIdx =
          groupBy === 0
            ? mIdx
            : groupBy === 1
              ? e.p
              : groupBy === 2
                ? e.dow
                : Number(e.agent);
        breakdownSessionSets[bIdx]!.add(e.id);
      }
    } else {
      const weight = metric === 1 ? 1 : metric === 2 ? e.tokens : e.cost;
      dayTotals[dIdx] = dayTotals[dIdx]! + weight;
      if (modelCount > 0) {
        const flat = dIdx * modelCount + mIdx;
        dayModelTotals![flat] = dayModelTotals![flat]! + weight;
      }
      hourTotals[e.hour] = hourTotals[e.hour]! + weight;

      if (groupBy !== 3) {
        const bIdx =
          groupBy === 0
            ? mIdx
            : groupBy === 1
              ? e.p
              : groupBy === 2
                ? e.dow
                : Number(e.agent);
        breakdownTotals[bIdx] = breakdownTotals[bIdx]! + weight;
      }
    }

    if (selectedDay === null || e.dayTs === selectedDay) {
      selReplies++;
      selTokens += e.tokens;
      selCost += e.cost;
      selCacheRows.push(e);

      let acc = sessionMap.get(e.id);
      if (!acc) {
        acc = {
          id: e.id,
          p: e.p,
          replies: 0,
          tokens: 0,
          cost: 0,
          latestAt: e.at,
          modelIndices: new Set(),
        };
        sessionMap.set(e.id, acc);
      }
      acc.replies++;
      acc.tokens += e.tokens;
      acc.cost += e.cost;
      if (e.at > acc.latestAt) acc.latestAt = e.at;
      acc.modelIndices.add(mIdx);
    }
  }

  const totals: [number, number, number, number] = [
    totalSessions.size,
    totalReplies,
    totalTokens,
    totalCost,
  ];

  const days: DayBucket[] = [];
  let maxDayValue = 0;
  for (let i = 0; i < span; i++) {
    const value =
      metric === 0 ? daySessionSets![i]!.size : dayTotals[i]!;
    if (value > maxDayValue) maxDayValue = value;
    const weights: number[] = new Array(modelCount);
    if (metric === 0) {
      const perModel = dayModelSessionSets![i]!;
      for (let m = 0; m < modelCount; m++) {
        weights[m] = perModel.get(m)?.size ?? 0;
      }
    } else {
      const base = i * modelCount;
      for (let m = 0; m < modelCount; m++) {
        weights[m] = dayModelTotals![base + m]!;
      }
    }
    days.push({
      d: dayDates[i]!,
      dayTs: dayTsList[i]!,
      value,
      weights,
    });
  }

  const hourly = new Array<number>(24).fill(0);
  if (metric === 0 && dayHourSessions) {
    for (const [hk, set] of dayHourSessions) {
      const h = hk % 24;
      hourly[h] = hourly[h]! + set.size;
    }
    for (let h = 0; h < 24; h++) hourly[h] = hourly[h]! / span;
  } else {
    for (let h = 0; h < 24; h++) hourly[h] = hourTotals[h]! / span;
  }

  const denom = totals[metric] || 1;
  const breakdown: BreakdownItem[] = breakdownKeys.map((label, i) => {
    const value =
      metric === 0 ? breakdownSessionSets![i]!.size : breakdownTotals[i]!;
    return {
      label,
      value,
      colorIndex: groupBy === 0 ? i : null,
      percent: (100 * value) / denom,
    };
  });
  if (groupBy === 0 || groupBy === 1) {
    breakdown.sort(
      (a, b) => b.value - a.value || a.label.localeCompare(b.label),
    );
  }

  const rows: SessionRow[] = [...sessionMap.values()].map((acc) => ({
    id: acc.id,
    title: prepared.sessions.get(acc.id)?.title ?? "Untitled session",
    project: prepared.projects[acc.p] ?? "No project",
    replies: acc.replies,
    tokens: acc.tokens,
    cost: acc.cost,
    latestAt: acc.latestAt,
    modelIndices: [...acc.modelIndices].sort((a, b) => a - b),
  }));

  rows.sort((a, b) => {
    if (metric === 0) {
      return b.latestAt - a.latestAt || b.tokens - a.tokens;
    }
    const diff =
      metric === 1
        ? b.replies - a.replies
        : metric === 2
          ? b.tokens - a.tokens
          : b.cost - a.cost;
    return diff || b.latestAt - a.latestAt;
  });

  return {
    first,
    today,
    selectedDay,
    totals,
    models,
    days,
    maxDayValue: Math.max(1e-10, maxDayValue),
    hourly,
    breakdown,
    selection: {
      replies: selReplies,
      tokens: selTokens,
      cost: selCost,
      sessionCount: rows.length,
      cacheHitRate: cacheHitRate(selCacheRows),
      rows,
    },
  };
}
