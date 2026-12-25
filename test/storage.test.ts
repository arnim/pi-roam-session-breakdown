import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cacheHitRate } from "../cache.ts";
import { MissingStore, reader, UnsupportedStore } from "../storage.ts";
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

for (const [name, sql] of Object.entries({
  "unknown Chord version": "UPDATE chord_store_schema SET version=4",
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

test("Missing stores throw MissingStore and symlinks are rejected", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "usage-edge-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const load = reader();

  assert.throws(() => load(join(dir, "missing.sqlite")), MissingStore);

  const real = fixture(join(dir, "real"));
  const link = join(dir, "link.sqlite");
  symlinkSync(real, link);
  assert.throws(() => load(link), /Not a file/);
});
