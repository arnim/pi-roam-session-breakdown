// Version-specific adapter. No transcript content or raw database handles leave this module.
import { DatabaseSync } from "node:sqlite";
import { lstatSync } from "node:fs";
import type { Reply } from "./contract.ts";
const entries = '"pi.harness.durable:entries"',
  conversations = '"pi.harness.durable:conversations"';
const fields = [
  "input",
  "output",
  "cacheRead",
  "cacheWrite",
  "totalTokens",
] as const;
function counters(u: any) {
  return [...fields.map((k) => u[k]), u.cost?.total ?? 0];
}
function add(totals: Map<string, number[]>, key: string, u: any) {
  const last = totals.get(key);
  totals.set(
    key,
    counters(u).map((v, i) => v + (last?.[i] ?? 0)),
  );
}
function scan(db: DatabaseSync) {
  db.exec("PRAGMA query_only=ON; BEGIN");
  const replies: Reply[] = [],
    actual = new Map<string, number[]>(),
    expected = new Map<string, number[]>();
  let different = false,
    unpriced = 0;
  // Entries are physical commits. Never walk the inherited context of a fork.
  const rows =
    db.prepare(`SELECT e.conversation_id cid, c.owner_conversation_id parent,
 json_extract(e.record,'$.model[0].timestamp') at_ms,json_extract(e.record,'$.model[0].provider') provider,
 json_extract(e.record,'$.model[0].model') model,json_extract(e.record,'$.model[0].usage') usage
 FROM ${entries} e JOIN ${conversations} c ON c.id=e.conversation_id WHERE instr(e.record,'pi.assistant') AND json_extract(e.record,'$.kind')='pi.assistant' AND json_extract(e.record,'$.model[0].role')='assistant'`);
  for (const row of rows.iterate()) {
    const { cid, parent, at_ms: at, provider, model, usage } = row;
    if (
      typeof at !== "number" ||
      typeof provider !== "string" ||
      typeof model !== "string" ||
      typeof usage !== "string"
    )
      throw Error("Unsupported assistant record");
    const u = JSON.parse(usage);
    if (!counters(u).every(Number.isFinite)) throw Error("Invalid usage");
    const cache = u.cacheRead + u.cacheWrite;
    if (u.totalTokens !== u.input + u.output + cache) different = true;
    if (u.totalTokens && !u.cost?.total && !u.cost?.totalFromProvider)
      unpriced++;
    replies.push({
      at,
      provider,
      model,
      agent: parent !== 0,
      input: u.input,
      output: u.output,
      cacheRead: u.cacheRead,
      cacheWrite: u.cacheWrite,
      cost: u.cost?.total ?? 0,
    });
    add(actual, `conversation:${cid}/${provider}/${model}`, u);
  }
  for (const row of db
    .prepare(
      `SELECT namespace,r.kind,content FROM chord_documents d JOIN chord_revisions r ON r.document_id=d.id WHERE d.kind='pi.usage' AND retired_at IS NULL`,
    )
    .iterate()) {
    if (row.kind !== "base") {
      different = true;
      continue;
    }
    const ledger = JSON.parse(String(row.content));
    for (const [key, u] of Object.entries(ledger.models))
      add(expected, `${row.namespace}/${key}`, u);
    if (Object.keys(ledger.tools).length) different = true;
  }
  for (const k of new Set([...actual.keys(), ...expected.keys()])) {
    const a = actual.get(k),
      b = expected.get(k);
    if (!a || !b || a.some((n, i) => !(Math.abs(n - b[i]!) < 1e-7)))
      different = true;
  }
  return { replies, different, unpriced };
}
function signature(path: string) {
  return [path, path + "-wal"]
    .map((p) => {
      const s = lstatSync(p, { bigint: true, throwIfNoEntry: false });
      if (!s) return "-";
      if (!s.isFile()) throw Error("Not a file");
      return `${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
    })
    .join("/");
}
export function reader() {
  const cache = new Map<
    string,
    { stamp: string; value: ReturnType<typeof scan> }
  >();
  return (path: string) => {
    const stamp = signature(path),
      old = cache.get(path);
    if (old && old.stamp === stamp) return old.value;
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const value = scan(db);
      if (signature(path) === stamp) {
        if (cache.size >= 512) cache.delete(cache.keys().next().value!);
        cache.set(path, { stamp, value });
      }
      return value;
    } finally {
      db.close();
    }
  };
}
