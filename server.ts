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
  MissingStore,
  UnsupportedStore,
  type SessionSource,
} from "./src/storage/storage.ts";

type Outcome =
  | { kind: "skip" }
  | {
      kind: "ok";
      session: Snapshot["sessions"][number];
      different: boolean;
      toolCost: number;
      backgroundCost: number;
      backgroundTokens: number;
      unpriced: number;
    }
  | { kind: "unsupported" }
  | { kind: "failed" };

export default defineFacet((host) => {
  const discover = localStores();
  host.serve(
    Dashboard,
    (_params, _principal, { person }, self) => {
      const runtime = self.registry(ServerRuntime);
      return {
        load: async (_, ctx) => {
          ctx.abortSignal?.throwIfAborted();
          const sources = await discover(runtime.value.dataDir);
          const result: Snapshot = {
            sessions: [],
            failed: 0,
            unsupported: 0,
            differences: 0,
            toolCost: 0,
            backgroundCost: 0,
            backgroundTokens: 0,
            unpriced: 0,
          };
          for (let i = 0; i < sources.length; i += 6) {
            ctx.abortSignal?.throwIfAborted();
            const outcomes = await Promise.all(
              sources
                .slice(i, i + 6)
                .map(({ session, read }) =>
                  permitted(session, person, ctx, read),
                ),
            );
            ctx.abortSignal?.throwIfAborted();
            for (const item of outcomes) {
              if (item.kind === "skip") continue;
              if (item.kind === "unsupported") {
                result.unsupported++;
                continue;
              }
              if (item.kind === "failed") {
                result.failed++;
                continue;
              }
              result.sessions.push(item.session);
              result.differences += Number(item.different);
              result.toolCost += item.toolCost;
              result.backgroundCost += item.backgroundCost;
              result.backgroundTokens += item.backgroundTokens;
              result.unpriced += item.unpriced;
            }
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
): Promise<Outcome> {
  ctx.abortSignal?.throwIfAborted();
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKeyOf({ kind: "person", person }),
  });
  try {
    const current = () =>
      access.state.value.kind === "live" ? access.answer.value : null;
    const given = current();
    if (!given?.ticks.includes("read")) return { kind: "skip" };
    let locate;
    try {
      locate = await ctx.get(Locate, {
        ...NOT_ASKED,
        workspace: session,
        thing: given.agentThing,
      });
    } catch (error) {
      if (ctx.abortSignal?.aborted) throw error;
      return { kind: "failed" };
    }
    try {
      const location =
        locate.state.value.kind === "live" ? locate.located.value : null;
      if (location?.kind !== "ready" || !current()?.ticks.includes("read"))
        return { kind: "skip" };
      const project = location.path.findLast(
        (p) => p.kind === "pi.coding.project",
      );
      let usage;
      try {
        usage = read();
      } catch (error) {
        if (error instanceof MissingStore) return { kind: "skip" };
        if (error instanceof UnsupportedStore) return { kind: "unsupported" };
        return { kind: "failed" };
      }
      return {
        kind: "ok",
        session: {
          id: session,
          title: location.path.at(-1)?.name || "Untitled session",
          project: project?.name || "No project",
          projectId: project?.workspace || "",
          replies: usage.replies,
        },
        different: usage.different,
        toolCost: usage.toolCost,
        backgroundCost: usage.backgroundCost,
        backgroundTokens: usage.backgroundTokens,
        unpriced: usage.unpriced,
      };
    } finally {
      locate.release();
    }
  } finally {
    access.release();
  }
}
