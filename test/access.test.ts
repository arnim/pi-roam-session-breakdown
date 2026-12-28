import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BACKGROUND_CONTEXT as ctx,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  owner,
  person,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Dashboard } from "../contract.ts";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { fixture } from "./fixture.ts";
test("Person-scoped session visibility with a shared warm cache", async (tctx) => {
  // The installed runtime's built-in plugins live in node_modules. Pi Roam
  // rejects nested plugins, so load just our plugin files outside the checkout.
  const source = join(import.meta.dirname, "..");
  const root = mkdtempSync(join(tmpdir(), "session-breakdown-"));
  tctx.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of readdirSync(source, { withFileTypes: true })) {
    if (
      file.isFile() &&
      /\.(tsx?|js|json)$/.test(file.name) &&
      file.name !== "package-lock.json"
    )
      copyFileSync(join(source, file.name), join(root, file.name));
  }
  cpSync(join(source, "src"), join(root, "src"), { recursive: true });
  const t = await testServer({ plugins: [root] }, ctx);
  try {
    const by = await owner(t, ctx);
    const h = await t.host.root(async (c) => {
      const things = await c.get(Things, {});
      return makeWorkspace(
        things,
        SessionWorkspace,
        {
          workspace: await things.pi({}, c),
          name: "Example",
          input: { model: null, location: null },
          by: { kind: "person", person: by.person },
        },
        c,
      );
    }, ctx);
    const path = fixture(join(t.dataDir, "workers", h.workspace), true, 4);
    const read = async (who: Awaited<ReturnType<typeof owner>>) => {
      const client = await t.client(who, ctx);
      try {
        return await client.root(
          async (c) => (await c.get(Dashboard, {})).load({}, c),
          ctx,
        );
      } finally {
        await client.close(ctx);
      }
    };
    const yes = await read(await owner(t, ctx));
    assert.equal(yes.failed, 0);
    assert.equal(yes.toolCost, 0.002);
    assert.equal(yes.differences, 0);
    assert.equal(yes.sessions.length, 1);
    assert.equal(yes.sessions[0].replies.length, 2);
    const no = await read(await person(t, { name: "Other" }, ctx));
    assert.equal(no.sessions.length, 0);
    assert.equal(no.toolCost, 0);
    const store = await thingsStore(t.host, ctx);
    await store.setArchived(
      { workspace: h.workspace, parent: store.pi, archived: true },
      ctx,
    );
    assert.equal((await read(by)).sessions.length, 0);
    await store.setArchived(
      { workspace: h.workspace, parent: store.pi, archived: false },
      ctx,
    );
    assert.equal((await read(by)).sessions.length, 1);
    const db = new DatabaseSync(path);
    try {
      db.exec("UPDATE chord_store_schema SET version=99");
    } finally {
      db.close();
    }
    const incompatible = await read(by);
    assert.equal(incompatible.unsupported, 1);
    assert.equal(incompatible.failed, 0);
    assert.equal(incompatible.sessions.length, 0);
    assert.equal(
      (await read(await person(t, { name: "Guest" }, ctx))).unsupported,
      0,
    );

    // Worker directory without store.sqlite yet is skipped, not counted as failed.
    mkdirSync(
      join(t.dataDir, "workers", "00000000-0000-4000-8000-000000000099"),
      { recursive: true },
    );
    const afterEmptyDir = await read(by);
    assert.equal(afterEmptyDir.failed, 0);

    // Non-person principal (server) is denied by Dashboard admission.
    await assert.rejects(
      t.host.root(async (c) => (await c.get(Dashboard, {})).load({}, c), ctx),
    );

    // Aborted load rejects instead of returning a partial Snapshot.
    const abort = new AbortController();
    abort.abort(new Error("cancelled"));
    const client = await t.client(by, ctx);
    try {
      await assert.rejects(
        client.root(
          async (c) =>
            (await c.get(Dashboard, {})).load(
              {},
              withAbortSignal(abort.signal, c),
            ),
          ctx,
        ),
      );
    } finally {
      await client.close(ctx);
    }
  } finally {
    await t.close(ctx);
  }
});
