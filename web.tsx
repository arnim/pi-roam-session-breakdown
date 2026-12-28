import {
  defineFacet,
  Translations,
  withAbortSignal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import {
  command,
  pageHold,
  useCommand,
  useLinks,
  useAction,
  useHeld,
  ChatBubbleIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { DashboardState } from "./src/analytics/analytics.ts";
import { Dashboard, messages, type Snapshot } from "./contract.ts";
import { breakdown } from "./plugin.ts";
import { BreakdownModal } from "./src/ui/dashboard.tsx";

const action = {
  id: breakdown.id("open"),
  title: messages.message("title"),
  icon: ChatBubbleIcon,
};
const params = {},
  noRead = [] as const;

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  command(self, action);
  pageHold(self, Launcher);
});

function Launcher() {
  const [open, setOpen] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [state, setState] = useState<DashboardState>({});
  useCommand(action, () => setOpen(true));
  return open ? (
    <Panel
      key={generation}
      state={state}
      setState={setState}
      reopen={() => setGeneration((g) => g + 1)}
      close={() => setOpen(false)}
    />
  ) : null;
}

function Panel({
  close,
  reopen,
  state,
  setState,
}: {
  close: () => void;
  reopen: () => void;
  state: DashboardState;
  setState: (state: DashboardState) => void;
}) {
  const links = useLinks();
  const hold = useHeld(Dashboard, params, noRead);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const load = held?.plain.load;
  const { overlap } = useAction(held);
  const run = useEffectEvent(overlap);
  const [data, setData] = useState<Snapshot>();
  const [attempt, retry] = useState(0),
    [failure, setFailure] = useState<string | null>(null),
    [busy, setBusy] = useState(true);

  const holdFailed = !["loading", "ready"].includes(hold.kind);
  const refresh = () => {
    if (holdFailed || !load) reopen();
    else retry((x) => x + 1);
  };

  useEffect(() => {
    if (!load) return;
    const abort = new AbortController();
    setFailure(null);
    setBusy(true);
    void run((ctx) => load({}, withAbortSignal(abort.signal, ctx))).then(
      (answer) => {
        if (abort.signal.aborted) return;
        if (answer.kind === "done") {
          setData(answer.value);
        } else {
          console.error("Session Breakdown failed", answer.error);
          setFailure(answer.error || "Unable to read session usage.");
        }
        setBusy(false);
      },
    );
    return () => abort.abort();
  }, [attempt, load]);

  const errorMessage =
    failure ?? (holdFailed ? "Unable to connect to Session Breakdown." : null);
  const waiting = busy || errorMessage !== null || !load;

  return (
    <BreakdownModal
      data={waiting ? undefined : data}
      error={errorMessage}
      state={state}
      setState={setState}
      refresh={refresh}
      close={close}
      openSession={(workspace: SessionId) =>
        links.open({ kind: "workspace", workspace })
      }
    />
  );
}
