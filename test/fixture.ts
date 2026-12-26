import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
export function fixture(folder: string, withTools = false, schema: 3 | 4 = 3) {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, "store.sqlite");
  const db = new DatabaseSync(path);
  db.exec(`create table chord_store_schema(version integer);
 insert into chord_store_schema values(${schema});
 create table "pi.harness.durable:entries" (conversation_id integer,record text,"record$v" integer default 1);
 create table "pi.harness.durable:conversations" (id integer,owner_conversation_id integer,"record$v" integer default 1);
 create table chord_documents(id integer,owner text not null default 'pi.harness.durable',namespace text,kind text,retired_at integer,version integer);
 create table chord_revisions(document_id integer,kind text,content text,version integer);
 insert into "pi.harness.durable:conversations"(id,owner_conversation_id) values(1,0),(2,1);
 insert into "pi.harness.durable:entries"(conversation_id,record) values(1,'{"kind":"pi.tool-result"}');`);
  for (const id of [1, 2]) {
    const provider = id === 1 ? "first" : "second",
      usage = {
        input: 12,
        output: 7,
        reasoning: 2,
        cacheRead: 5,
        cacheWrite: 1,
        totalTokens: 25,
        cost: { total: 0.001 },
      };
    const record = {
      kind: "pi.assistant",
      model: [
        {
          role: "assistant",
          content: "private message",
          provider,
          model: "example",
          timestamp: Date.now(),
          usage,
        },
      ],
    };
    db.prepare(
      'insert into "pi.harness.durable:entries"(conversation_id,record) values(?,?)',
    ).run(id, JSON.stringify(record));
    db.prepare(
      "insert into chord_documents(id,namespace,kind,retired_at,version) values(?,?,'pi.usage',NULL,1)",
    ).run(id, `conversation:${id}`);
    db.prepare("insert into chord_revisions values(?,'base',?,1)").run(
      id,
      JSON.stringify({
        models: { [provider + "/example"]: usage },
        tools: withTools ? { search: usage } : {},
      }),
    );
  }
  db.close();
  return path;
}
