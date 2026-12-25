// Storage-independent usage accounting. Inputs contain counters, never transcript text.
import type { Reply } from "./contract.ts";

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
  unpriced: number;
};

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

export function reconcile(
  entries: Iterable<AssistantUsage>,
  ledger: Iterable<LedgerRow>,
): SessionUsage {
  const actual = new Map<string, number[]>(),
    expected = new Map<string, number[]>();
  const result: SessionUsage = { replies: [], different: false, unpriced: 0, toolCost: 0 };
  for (const row of entries) {
    const {
      at,
      provider,
      model,
      agent,
      counters: { input, output, cacheRead, cacheWrite, totalTokens, cost },
    } = row;
    if (totalTokens !== input + output + cacheRead + cacheWrite)
      result.different = true;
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
  if (actual.size !== expected.size) result.different = true;
  for (const [key, a] of actual) {
    const b = expected.get(key);
    if (!b || a.some((n, i) => Math.abs(n - b[i]!) >= 1e-7))
      result.different = true;
  }
  return result;
}
