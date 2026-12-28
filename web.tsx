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
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { DashboardState } from "./analytics.ts";
import { Dashboard, messages, type Snapshot } from "./contract.ts";
import { breakdown } from "./plugin.ts";
import { mount } from "./dashboard.ts";

const action = {
  id: breakdown.id("open"),
  title: messages.message("title"),
  icon: ChatBubbleIcon,
};
const params = {},
  noRead = [] as const;

const fallbackButtonStyle = {
  background: "transparent",
  color: "var(--semantic-color-text-primary)",
  font: "inherit",
  border: "1px solid var(--semantic-color-border-primary)",
  borderRadius: 8,
  padding: "6px 11px",
  cursor: "pointer",
} as const;

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  command(self, action);
  pageHold(self, Launcher);
});

function Launcher() {
  const [open, setOpen] = useState(false);
  const [generation, setGeneration] = useState(0);
  const state = useRef<DashboardState>({});
  useCommand(action, () => setOpen(true));
  return open ? (
    <Panel
      key={generation}
      state={state.current}
      reopen={() => setGeneration((g) => g + 1)}
      close={() => setOpen(false)}
    />
  ) : null;
}

function Panel({
  close,
  reopen,
  state,
}: {
  close: () => void;
  reopen: () => void;
  state: DashboardState;
}) {
  const links = useLinks();
  const hold = useHeld(Dashboard, params, noRead);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const load = held?.plain.load;
  const { overlap } = useAction(held);
  const run = useEffectEvent(overlap);
  const dialog = useRef<HTMLDialogElement>(null),
    node = useRef<HTMLDivElement>(null),
    dispose = useRef<(() => void) | null>(null);
  const [attempt, retry] = useState(0),
    [failure, setFailure] = useState<string | null>(null),
    [busy, setBusy] = useState(true);

  const holdFailed = !["loading", "ready"].includes(hold.kind);
  const refresh = () => {
    if (holdFailed || !load) reopen();
    else retry((x) => x + 1);
  };

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      dispose.current?.();
      dispose.current = null;
      el.close();
    };
  }, []);

  const show = useEffectEvent((data: Snapshot) => {
    const el = node.current!;
    dispose.current?.();
    dispose.current = mount(
      el.shadowRoot ?? el.attachShadow({ mode: "open" }),
      data,
      (workspace: SessionId) => links.open({ kind: "workspace", workspace }),
      state,
      refresh,
      close,
      dialog.current,
    );
  });

  useEffect(() => {
    if (!load) return;
    const abort = new AbortController();
    setFailure(null);
    setBusy(true);
    void run((ctx) => load({}, withAbortSignal(abort.signal, ctx))).then(
      (answer) => {
        if (abort.signal.aborted) return;
        if (answer.kind === "done") {
          try {
            show(answer.value);
          } catch (e) {
            console.error("Session Breakdown render failed", e);
            setFailure("Unable to render session usage.");
          }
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
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label="Session Breakdown"
      style={{
        width: "min(980px,96vw)",
        maxHeight: "92dvh",
        margin: "auto",
        padding: 0,
        background: "var(--semantic-color-background-canvas)",
        color: "var(--semantic-color-text-primary)",
        border: "1px solid var(--semantic-color-border-primary)",
        borderRadius: 16,
        overflow: "auto",
      }}
    >
      {waiting && (
        <div
          style={{
            padding: 24,
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            font: "14px/1.5 system-ui",
          }}
        >
          <span>{errorMessage ?? "Reading local sessions…"}</span>
          {errorMessage !== null && (
            <button style={fallbackButtonStyle} onClick={refresh}>
              Retry
            </button>
          )}
          <button style={fallbackButtonStyle} onClick={close}>
            Close
          </button>
        </div>
      )}
      <div ref={node} hidden={waiting} />
    </dialog>
  );
}
