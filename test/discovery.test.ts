import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { localStores } from "../src/storage/storage.ts";
import { fixture } from "./fixture.ts";

test("Discovery keeps more than 512 stores warm and prunes removed workers", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "discovery-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const template = fixture(dir);
  const workers = join(dir, "workers");
  for (let i = 0; i < 513; i++) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const folder = join(workers, id);
    mkdirSync(folder, { recursive: true });
    copyFileSync(template, join(folder, "store.sqlite"));
  }
  const discover = localStores();
  const first = await discover(dir);
  assert.equal(first.length, 513);
  const warm = new Map(first.map(({ session, read }) => [session, read()]));
  for (const { session, read } of await discover(dir))
    assert.equal(read(), warm.get(session));

  // Moving the directory leaves the database signature unchanged.
  const removed = first[0]!.session;
  const folder = join(workers, removed);
  const parked = join(dir, "parked");
  renameSync(folder, parked);
  assert.equal((await discover(dir)).length, 512);
  renameSync(parked, folder);
  const restored = await discover(dir);
  assert.equal(restored.length, 513);
  for (const { session, read } of restored) {
    if (session === removed) assert.notEqual(read(), warm.get(session));
    else assert.equal(read(), warm.get(session));
  }
});
