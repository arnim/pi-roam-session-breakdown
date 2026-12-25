import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  allow,
  callerKeyOf,
  constant,
  defineFacet,
  deny,
  Locate,
  NOT_ASKED,
  type SessionId,
  type Ctx,
  type PiRoamPrincipal,
  type PersonId,
} from "@earendil-works/pi-roam/v1";
import {
  ServerRuntime,
  SessionAccess,
} from "@earendil-works/pi-roam/v1/server";
import { Dashboard, type Snapshot } from "./contract.ts";
import { reader } from "./storage.ts";

export default defineFacet((host) => {
  const read = reader();
  host.serve(
    Dashboard,
    (_params, _principal, { person }, self) => {
      const runtime = self.registry(ServerRuntime);
      return {
        load: async (_, ctx) => {
          const root = join(runtime.value.dataDir, "workers");
          const result: Snapshot = {
            sessions: [],
            failed: 0,
            differences: 0,
            unpriced: 0,
          };
          const dirs = (
            await readdir(root, { withFileTypes: true }).catch((e) => {
              if (e.code === "ENOENT") return [];
              throw e;
            })
          ).filter(
            (d) =>
              d.isDirectory() &&
              /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(d.name),
          );
          for (let i = 0; i < dirs.length; i += 6) {
            ctx.abortSignal?.throwIfAborted();
            await Promise.all(
              dirs.slice(i, i + 6).map(async (d) => {
                const session = d.name as SessionId;
                try {
                  const item = await permitted(session, person, ctx, () =>
                    read(join(root, d.name, "store.sqlite")),
                  );
                  if (!item) return;
                  result.sessions.push(item.session);
                  result.differences += Number(item.different);
                  result.unpriced += item.unpriced;
                } catch {
                  result.failed++;
                }
              }),
            );
          }
          return result;
        },
      };
    },
    {
      admit: (_, p) =>
        constant(
          p.kind === "person"
            ? allow({ person: p.person })
            : deny("People only"),
        ),
    },
  );
});
async function permitted(
  session: SessionId,
  person: PersonId,
  ctx: Ctx<PiRoamPrincipal>,
  read: () => ReturnType<ReturnType<typeof reader>>,
) {
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKeyOf({ kind: "person", person }),
  });
  try {
    const current = () =>
      access.state.value.kind === "live" ? access.answer.value : null;
    const given = current();
    if (!given?.ticks.includes("read")) return null;
    const locate = await ctx.get(Locate, {
      ...NOT_ASKED,
      workspace: session,
      thing: given.agentThing,
    });
    try {
      const location =
        locate.state.value.kind === "live" ? locate.located.value : null;
      if (location?.kind !== "ready" || !current()?.ticks.includes("read"))
        return null;
      const project = location.path.findLast(
        (p) => p.kind === "pi.coding.project",
      );
      const { replies, different, unpriced } = read();
      return {
        session: {
          id: session,
          title: location.path.at(-1)?.name || "Untitled session",
          project: project?.name || "No project",
          projectId: project?.workspace || "",
          replies,
        },
        different,
        unpriced,
      };
    } finally {
      locate.release();
    }
  } finally {
    access.release();
  }
}
