// Storage-independent usage accounting. Inputs contain counters, never transcript text.
import type { Reply } from "../../contract.ts";

export type Counters = Pick<
  Reply,
  "input" | "output" | "cacheRead" | "cacheWrite" | "cost"
> & { totalTokens: number };
export type UsageRecord = { bucket: string; counters: Counters };
export type LedgerRow =
  | ({ kind: "model" } & UsageRecord)
  | { kind: "tool"; cost: number };
export type AssistantUsage = UsageRecord &
  Pick<Reply, "at" | "provider" | "model" | "agent"> & { unpriced: boolean };
export type SessionUsage = {
  replies: Reply[];
  different: boolean;
  toolCost: number;
  backgroundCost: number;
  backgroundTokens: number;
  unpriced: number;
};

export function emptyUsage(): SessionUsage {
  return {
    replies: [],
    different: false,
    toolCost: 0,
    backgroundCost: 0,
    backgroundTokens: 0,
    unpriced: 0,
  };
}

function accumulate(
  map: Map<string, number[]>,
  { bucket, counters: u }: UsageRecord,
) {
  const previous = map.get(bucket);
  const values = [
    u.input,
    u.output,
    u.cacheRead,
    u.cacheWrite,
    u.totalTokens,
    u.cost,
  ];
  map.set(
    bucket,
    values.map((v, i) => v + (previous?.[i] ?? 0)),
  );
}

const EPSILON = 1e-7;

export function reconcile(
  entries: Iterable<AssistantUsage>,
  ledger: Iterable<LedgerRow>,
): SessionUsage {
  const actual = new Map<string, number[]>(),
    expected = new Map<string, number[]>();
  const result = emptyUsage();
  for (const row of entries) {
    const {
      at,
      provider,
      model,
      agent,
      counters: { input, output, cacheRead, cacheWrite, cost },
    } = row;
    if (row.unpriced) result.unpriced++;
    result.replies.push({
      at,
      provider,
      model,
      agent,
      input,
      output,
      cacheRead,
      cacheWrite,
      cost,
    });
    accumulate(actual, row);
  }
  for (const row of ledger) {
    if (row.kind === "tool") result.toolCost += row.cost;
    else accumulate(expected, row);
  }

  for (const key of actual.keys()) {
    if (!expected.has(key)) result.different = true;
  }

  for (const [key, b] of expected) {
    const a = actual.get(key) ?? [0, 0, 0, 0, 0, 0];
    // Assistant replies can never exceed the cumulative ledger; if they do,
    // the ledger is missing commits or out of sync. Conversely, non-reply model
    // calls (context compaction, prompt cache warming) add directly to the
    // ledger without creating pi.assistant entries, so expected >= actual is
    // tracked as background spend rather than a discrepancy.
    if (a.some((n, i) => n - b[i]! >= EPSILON)) {
      result.different = true;
      continue;
    }
    const extraTokens =
      b[0]! - a[0]! + (b[1]! - a[1]!) + (b[2]! - a[2]!) + (b[3]! - a[3]!);
    const extraCost = b[5]! - a[5]!;
    if (extraTokens >= EPSILON) result.backgroundTokens += extraTokens;
    if (extraCost >= EPSILON) result.backgroundCost += extraCost;
  }
  return result;
}
