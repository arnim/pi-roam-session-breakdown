import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cacheHitRate } from "../src/analytics/cache.ts";
import { MissingStore, reader, UnsupportedStore } from "../src/storage/storage.ts";
import { fixture } from "./fixture.ts";
test("Committed replies and ledger comparison, no content, cache invalidation", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = fixture(dir),
    load = reader(),
    data = load(path);
  assert.equal(data.different, false);
  assert.equal(data.replies.length, 2);
  assert.equal(data.replies.filter((r) => r.agent).length, 1);
  assert.equal(
    data.replies.reduce(
      (n, r) => n + r.input + r.output + r.cacheRead + r.cacheWrite,
      0,
    ),
    50,
  );
  assert.equal(cacheHitRate(data.replies), 5 / 18);
  assert(!JSON.stringify(data).includes("private message"));
  assert.equal(load(path), data);
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA journal_mode=WAL; delete from chord_revisions");
    assert(load(path).different);
  } finally {
    db.close();
  }
});

test("Cache hits exclude writes, weight by prompt size and handle no input", () => {
  const writes = { input: 0, cacheRead: 0, cacheWrite: 10 };
  const reads = { input: 0, cacheRead: 90, cacheWrite: 0 };
  assert.equal(cacheHitRate([writes]), 0);
  assert.equal(cacheHitRate([reads]), 1);
  assert.equal(cacheHitRate([writes, reads]), 0.9);
  assert.equal(
    cacheHitRate([{ input: 0, cacheRead: 0, cacheWrite: 0 }]),
    undefined,
  );
  assert.equal(cacheHitRate([]), undefined);
});

test("Chord 4 preserves Chord 3 usage and still rejects incompatible records", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-reset-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = fixture(dir, true);
  const load = reader();
  const before = load(path);
  const db = new DatabaseSync(path);
  try {
    db.exec("UPDATE chord_store_schema SET version=4");
    const after = load(path);
    assert.notEqual(after, before); // not just a cache hit
    assert.deepEqual(after, before);
    db.exec('UPDATE "pi.harness.durable:entries" SET "record$v"=2');
    assert.throws(() => load(path), UnsupportedStore);
  } finally {
    db.close();
  }
});

for (const [name, sql] of Object.entries({
  "unknown Chord version": "UPDATE chord_store_schema SET version=5",
  "ambiguous Chord version": "INSERT INTO chord_store_schema VALUES(4)",
  "missing column":
    "ALTER TABLE chord_documents RENAME COLUMN namespace TO address",
  "unknown record version":
    'UPDATE "pi.harness.durable:entries" SET "record$v"=2',
  "unknown ledger version": "UPDATE chord_revisions SET version=2",
  "delta ledger": "UPDATE chord_revisions SET kind='delta'",
  "missing assistant usage": `UPDATE "pi.harness.durable:entries" SET record=json_remove(record,'$.model[0].usage') WHERE conversation_id=2`,
  "changed message shape": `UPDATE "pi.harness.durable:entries" SET record=json_remove(record,'$.model[0].role') WHERE conversation_id=2`,
})) {
  test(`Reject the whole store for ${name}, even after a cached read`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), "usage-compat-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = fixture(dir),
      load = reader();
    assert.equal(load(path).replies.length, 2);
    const db = new DatabaseSync(path);
    try {
      db.exec(sql);
    } finally {
      db.close();
    }
    assert.throws(() => load(path), UnsupportedStore);
  });
}

test("Tool spend is separate from model reconciliation", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = fixture(dir, true);
  const load = reader();
  const data = load(path);
  assert.equal(data.toolCost, 0.002);
  assert.equal(data.different, false);
  assert.equal(data.replies.length, 2);
  const db = new DatabaseSync(path);
  try {
    db.exec(`UPDATE chord_revisions SET content = json_set(content, '$.models', json('{}'))`);
    assert.equal(load(path).different, true);
    db.exec(`DELETE FROM "pi.harness.durable:entries"`);
    const toolsOnly = load(path);
    assert.equal(toolsOnly.toolCost, 0.002);
    assert.equal(toolsOnly.different, false);
    assert.deepEqual(toolsOnly.replies, []);
  } finally {
    db.close();
  }
});

test("Background model spend (compaction/cache warming) is tracked separately from discrepancies", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-bg-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = fixture(dir, false, 4);
  const load = reader();
  const db = new DatabaseSync(path);
  try {
    // Simulate compaction/cache-warming adding extra model usage to pi.usage.models
    // on both an existing model bucket and a dedicated compaction model bucket.
    const extraSame = {
      input: 22,
      output: 11,
      cacheRead: 5,
      cacheWrite: 1,
      totalTokens: 39,
      cost: { total: 0.004 },
    };
    const extraOther = {
      input: 100,
      output: 40,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 140,
      cost: { total: 0.005 },
    };
    db.prepare(`UPDATE chord_revisions SET content=? WHERE document_id=1`).run(
      JSON.stringify({
        models: {
          "first/example": extraSame,
          "first/summarizer": extraOther,
        },
        tools: {},
      }),
    );
    const data = load(path);
    assert.equal(data.different, false);
    assert.equal(data.backgroundTokens, 154); // (22-12)+(11-7) + 140
    assert.ok(Math.abs(data.backgroundCost - 0.008) < 1e-9);

    // Ledger smaller than assistant replies IS a true discrepancy.
    db.prepare(`UPDATE chord_revisions SET content=? WHERE document_id=1`).run(
      JSON.stringify({
        models: {
          "first/example": {
            input: 5,
            output: 7,
            cacheRead: 5,
            cacheWrite: 1,
            totalTokens: 18,
            cost: { total: 0.001 },
          },
        },
        tools: {},
      }),
    );
    assert.equal(load(path).different, true);
  } finally {
    db.close();
  }
});

test("Provider totalTokens variance matching entry and ledger is not flagged as a discrepancy", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-total-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = fixture(dir);
  const load = reader();
  const db = new DatabaseSync(path);
  try {
    // e.g. Gemini totalTokenCount exceeding input+output+cacheRead+cacheWrite
    db.exec(
      `UPDATE "pi.harness.durable:entries" SET record=json_set(record,'$.model[0].usage.totalTokens',30) WHERE conversation_id=1`,
    );
    db.exec(
      `UPDATE chord_revisions SET content=json_set(content,'$.models."first/example".totalTokens',30) WHERE document_id=1`,
    );
    const data = load(path);
    assert.equal(data.different, false);
    assert.equal(data.backgroundTokens, 0);
  } finally {
    db.close();
  }
});

test("Fresh Chord v3 store without Durable tables returns empty usage; symlinks and missing stores are rejected", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-edge-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const load = reader();

  // Missing store
  assert.throws(() => load(join(dir, "missing.sqlite")), MissingStore);

  // Fresh Chord v3 store before Durable creates its tables
  const fresh = join(dir, "fresh.sqlite");
  const db = new DatabaseSync(fresh);
  try {
    db.exec(`
      create table chord_store_schema(version integer);
      insert into chord_store_schema values(3);
      create table chord_documents(id integer,owner text not null,namespace text,kind text,retired_at integer,version integer);
      create table chord_revisions(document_id integer,kind text,content text,version integer);
    `);
  } finally {
    db.close();
  }
  const empty = load(fresh);
  assert.deepEqual(empty.replies, []);
  assert.equal(empty.different, false);

  // If a pi.usage doc owned by pi.harness.durable exists without Durable tables, reject
  const db2 = new DatabaseSync(fresh);
  try {
    db2.exec(
      `insert into chord_documents values(1,'pi.harness.durable','conversation:1','pi.usage',NULL,1)`,
    );
  } finally {
    db2.close();
  }
  assert.throws(() => load(fresh), UnsupportedStore);

  // Symlink is rejected
  const real = fixture(join(dir, "real"));
  const link = join(dir, "link.sqlite");
  symlinkSync(real, link);
  assert.throws(() => load(link), /Not a file/);
});
