import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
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
test("Person-scoped session visibility with a shared warm cache", async () => {
  const root = join(import.meta.dirname, "..");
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
    const path = fixture(join(t.dataDir, "workers", h.workspace), true);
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
  } finally {
    await t.close(ctx);
  }
});
