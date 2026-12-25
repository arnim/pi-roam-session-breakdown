import {
  defineFacet,
  Translations,
  withAbortSignal,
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
import { Dashboard, messages } from "./contract.ts";
import { breakdown } from "./plugin.ts";
import { mount } from "./dashboard.js";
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
  const [open, setOpen] = useState(false),
    state = useRef({});
  useCommand(action, () => setOpen(true));
  return open ? (
    <Panel state={state.current} close={() => setOpen(false)} />
  ) : null;
}
function Panel({ close, state }: { close: () => void; state: object }) {
  const links = useLinks();
  const hold = useHeld(Dashboard, params, noRead);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const load = held?.plain.load;
  const { overlap } = useAction(held);
  const run = useEffectEvent(overlap);
  const dialog = useRef<HTMLDialogElement>(null),
    node = useRef<HTMLDivElement>(null);
  const [attempt, retry] = useState(0),
    [failed, fail] = useState(false),
    [busy, setBusy] = useState(true);
  const refresh = () => retry((x) => x + 1);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const show = useEffectEvent((data: import("./contract.ts").Snapshot) => {
    const el = node.current!;
    mount(
      el.shadowRoot ?? el.attachShadow({ mode: "open" }),
      data,
      (workspace: import("@earendil-works/pi-roam/v1").SessionId) =>
        links.open({ kind: "workspace", workspace }),
      state,
      refresh,
      close,
    );
  });
  useEffect(() => {
    if (!load) return;
    const abort = new AbortController();
    fail(false);
    setBusy(true);
    void run((ctx) => load({}, withAbortSignal(abort.signal, ctx)))
      .then((answer) => {
        if (abort.signal.aborted) return;
        if (answer.kind === "done") show(answer.value);
        else fail(true);
        setBusy(false);
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          console.error("Session Breakdown failed", e);
          fail(true);
          setBusy(false);
        }
      });
    return () => abort.abort();
  }, [attempt, load]);
  const error = failed || !["loading", "ready"].includes(hold.kind);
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
        background: "#111719",
        color: "#eef4f3",
        border: "1px solid #314045",
        borderRadius: 16,
        overflow: "auto",
      }}
    >
      {(busy || error || !load) && (
        <div style={{ padding: 24 }}>
          {error ? "Unable to read session usage." : "Reading local sessions…"}{" "}
          {error && <button onClick={refresh}>Retry</button>}{" "}
          <button onClick={close}>Close</button>
        </div>
      )}
      <div ref={node} hidden={busy || error || !load} />
    </dialog>
  );
}
