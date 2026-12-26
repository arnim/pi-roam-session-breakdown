// Private Pi Roam 1.10–1.12 layout: Chord schemas 3 and 4, Durable records and usage documents v1.
// This is the only module that understands internal table names and JSON shapes.
import type { DatabaseSync } from "node:sqlite";
import type { AssistantUsage, Counters, LedgerRow, SessionUsage } from "./usage.ts";
import { emptyUsage, reconcile } from "./usage.ts";

export class UnsupportedStore extends Error {}
function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new UnsupportedStore(reason);
}
const owner = "pi.harness.durable",
  entries = `${owner}:entries`,
  conversations = `${owner}:conversations`;
const coreRequired = {
  chord_store_schema: ["version"],
  chord_documents: ["id", "owner", "namespace", "kind", "retired_at", "version"],
  chord_revisions: ["document_id", "kind", "content", "version"],
};
const durableRequired = {
  [entries]: ["conversation_id", "record", "record$v"],
  [conversations]: ["id", "owner_conversation_id", "record$v"],
};

function tableColumns(db: DatabaseSync, table: string) {
  return new Set(
    db
      .prepare("SELECT name FROM pragma_table_info(?)")
      .all(table)
      .map((r) => r.name),
  );
}

function validateLayout(db: DatabaseSync): boolean {
  for (const [table, fields] of Object.entries(coreRequired)) {
    const known = tableColumns(db, table);
    check(
      fields.every((f) => known.has(f)),
      `Unsupported columns: ${table}`,
    );
  }
  const versions = db.prepare("SELECT version FROM chord_store_schema").all();
  check(
    versions.length === 1 &&
      (versions[0]?.version === 3 || versions[0]?.version === 4),
    "Unsupported Chord schema",
  );

  const entriesCols = tableColumns(db, entries);
  const conversationsCols = tableColumns(db, conversations);
  if (entriesCols.size === 0 && conversationsCols.size === 0) {
    // A Chord store opened before Durable initialized has no Durable tables or usage docs.
    check(
      !db
        .prepare(
          `SELECT 1 FROM chord_documents WHERE owner=? AND kind='pi.usage' AND retired_at IS NULL LIMIT 1`,
        )
        .get(owner),
      `Unsupported columns: ${entries}`,
    );
    return false;
  }

  for (const [table, cols] of [
    [entries, entriesCols],
    [conversations, conversationsCols],
  ] as const) {
    const fields = durableRequired[table];
    check(
      fields.every((f) => cols.has(f)),
      `Unsupported columns: ${table}`,
    );
  }
  for (const table of [entries, conversations]) {
    check(
      !db
        .prepare(`SELECT 1 FROM "${table}" WHERE "record$v" IS NOT 1 LIMIT 1`)
        .get(),
      "Unsupported Durable record version",
    );
  }
  return true;
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parse(text: unknown): Record<string, unknown> {
  check(typeof text === "string", "Missing JSON object");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new UnsupportedStore("Invalid JSON");
  }
  check(object(data), "Invalid JSON object");
  return data;
}
function count(n: unknown): number {
  check(
    typeof n === "number" && Number.isSafeInteger(n) && n >= 0,
    "Unsupported token counter",
  );
  return n;
}
function decode(u: unknown): { counters: Counters; unpriced: boolean } {
  check(object(u), "Missing usage");
  const { input, output, cacheRead, cacheWrite, totalTokens, cost } = u;
  check(cost === undefined || object(cost), "Invalid cost");
  const amount = cost?.total ?? 0;
  check(
    typeof amount === "number" && Number.isFinite(amount) && amount >= 0,
    "Invalid amount",
  );
  const counters = {
    input: count(input),
    output: count(output),
    cacheRead: count(cacheRead),
    cacheWrite: count(cacheWrite),
    totalTokens: count(totalTokens),
    cost: amount,
  };
  return {
    counters,
    unpriced:
      counters.totalTokens > 0 &&
      amount === 0 &&
      cost?.totalFromProvider !== true,
  };
}
// Never follow a fork's inherited context. Validate every assistant row before counting it.
function* assistantRows(db: DatabaseSync): Generator<AssistantUsage> {
  const rows =
    db.prepare(`SELECT e.conversation_id cid, c.owner_conversation_id parent,
 json_array_length(e.record,'$.model') n, json_extract(e.record,'$.model[0].role') role,
 json_extract(e.record,'$.model[0].timestamp') at_ms,json_extract(e.record,'$.model[0].provider') provider,
 json_extract(e.record,'$.model[0].model') model,json_extract(e.record,'$.model[0].usage') usage
 FROM "${entries}" e LEFT JOIN "${conversations}" c ON c.id=e.conversation_id
 WHERE json_extract(e.record,'$.kind')='pi.assistant'`);
  for (const row of rows.iterate()) {
    const { cid, parent, at_ms: at, provider, model, usage } = row;
    check(
      row.n === 1 &&
        row.role === "assistant" &&
        typeof cid === "number" &&
        typeof parent === "number" &&
        typeof at === "number" &&
        Number.isSafeInteger(at) &&
        Math.abs(at) <= 8.64e15 &&
        typeof provider === "string" &&
        typeof model === "string",
      "Unsupported assistant record",
    );
    yield {
      at,
      provider,
      model,
      agent: parent !== 0,
      bucket: `conversation:${cid}/${provider}/${model}`,
      ...decode(parse(usage)),
    };
  }
}
function* ledgerRows(db: DatabaseSync): Generator<LedgerRow> {
  const seen = new Set<string>();
  for (const row of db
    .prepare(
      `SELECT d.namespace,d.version dv,r.version rv,r.kind,r.content
 FROM chord_documents d JOIN chord_revisions r ON r.document_id=d.id
 WHERE d.owner=? AND d.kind='pi.usage' AND d.retired_at IS NULL`,
    )
    .iterate(owner)) {
    const ns = row.namespace;
    check(
      typeof ns === "string" &&
        /^conversation:\d+$/.test(ns) &&
        !seen.has(ns) &&
        row.dv === 1 &&
        row.rv === 1 &&
        row.kind === "base",
      "Unsupported usage revision",
    );
    seen.add(ns);
    const ledger = parse(row.content);
    check(
      object(ledger.models) && object(ledger.tools),
      "Unsupported usage ledger",
    );
    for (const [key, value] of Object.entries(ledger.models))
      yield {
        kind: "model",
        bucket: `${ns}/${key}`,
        counters: decode(value).counters,
      };
    // Tool totals have no timestamped assistant counterpart.
    for (const value of Object.values(ledger.tools))
      yield { kind: "tool", cost: decode(value).counters.cost };
  }
}
export function readDurableUsage(db: DatabaseSync): SessionUsage {
  if (!validateLayout(db)) return emptyUsage();
  return reconcile(assistantRows(db), ledgerRows(db));
}
