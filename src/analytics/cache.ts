import type { Reply } from "../../contract.ts";

// Weight by prompt tokens, not by the number of replies. Writes are not hits.
export function cacheHitRate(
  rows: readonly Pick<Reply, "input" | "cacheRead" | "cacheWrite">[],
): number | undefined {
  let hits = 0,
    prompt = 0;
  for (const { input, cacheRead, cacheWrite } of rows) {
    hits += cacheRead;
    prompt += input + cacheRead + cacheWrite;
  }
  return prompt === 0 ? undefined : hits / prompt;
}
