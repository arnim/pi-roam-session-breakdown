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
import {
  localStores,
  UnsupportedStore,
  type SessionSource,
} from "./storage.ts";

export default defineFacet((host) => {
  const discover = localStores();
  host.serve(
    Dashboard,
    (_params, _principal, { person }, self) => {
      const runtime = self.registry(ServerRuntime);
      return {
        load: async (_, ctx) => {
          const sources = await discover(runtime.value.dataDir);
          const result: Snapshot = {
            sessions: [],
            failed: 0,
            unsupported: 0,
            differences: 0,
            toolCost: 0,
            unpriced: 0,
          };
          for (let i = 0; i < sources.length; i += 6) {
            ctx.abortSignal?.throwIfAborted();
            await Promise.all(
              sources.slice(i, i + 6).map(async ({ session, read }) => {
                try {
                  const item = await permitted(session, person, ctx, read);
                  if (!item) return;
                  result.sessions.push(item.session);
                  result.differences += Number(item.different);
                  result.toolCost += item.toolCost;
                  result.unpriced += item.unpriced;
                } catch (error) {
                  if (error instanceof UnsupportedStore) result.unsupported++;
                  else result.failed++;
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
  read: SessionSource["read"],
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
      const { replies, different, unpriced, toolCost } = read();
      return {
        session: {
          id: session,
          title: location.path.at(-1)?.name || "Untitled session",
          project: project?.name || "No project",
          projectId: project?.workspace || "",
          replies,
        },
        different,
        toolCost,
        unpriced,
      };
    } finally {
      locate.release();
    }
  } finally {
    access.release();
  }
}
