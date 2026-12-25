import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cacheHitRate } from "../cache.ts";
import { reader } from "../storage.ts";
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
