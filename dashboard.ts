import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Snapshot } from "./contract.ts";
import {
  computeView,
  dayOfWeek,
  escapeHtml,
  formatAxisValue,
  formatCurrency,
  formatHourlyReading,
  formatShort,
  formatValue,
  LABELS,
  plural,
  prepareData,
  SINGULAR_LABELS,
  SPANS,
  WEEKDAYS,
  type DashboardState,
  type GroupBy,
  type Metric,
  type Span,
} from "./analytics.ts";
import { layout, styles } from "./layout.ts";

const BASE_COLORS: readonly [number, number, number][] = [
  [98, 230, 191],
  [255, 172, 105],
  [165, 148, 255],
  [101, 180, 255],
  [246, 129, 181],
];

function palette(count: number): [number, number, number][] {
  const colors = BASE_COLORS.map((c) => [...c] as [number, number, number]);
  for (let i = colors.length; i < count; i++) {
    colors.push([
      Math.round(165 + 86 * Math.cos(i * 2.4)),
      Math.round(165 + 86 * Math.cos(i * 2.4 + 2)),
      Math.round(165 + 86 * Math.cos(i * 2.4 + 4)),
    ]);
  }
  return colors;
}

// Keep the same hue for swatches, bars and weighted day mixes. The inherited
// Pi scheme selects the darker variant on light surfaces, even mid-hover.
const chartColor = (c: readonly [number, number, number]) =>
  `light-dark(rgb(${c.map((v) => Math.round(v * 0.53)).join(",")}), rgb(${c.join(",")}))`;
const dot = (i: number) => `<i class="dot" data-dot="${i}"></i>`;
const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function mount(
  root: ShadowRoot,
  data: Snapshot,
  openSession: (id: SessionId) => void,
  state: DashboardState,
  refresh: () => void,
  close: () => void,
  keyTarget: EventTarget | null = root.host.parentElement,
): () => void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = layout;

  const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.getElementById(id) as T;

  const prepared = prepareData(data);
  const colors = palette(
    Math.max(prepared.routes.length, prepared.names.length),
  );
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  $("close").onclick = close;
  $("refresh").onclick = refresh;

  const statusParts = [
    "Local Pi Roam",
    `${plural(data.sessions.length, "readable session")}`,
    `Updated ${new Date().toLocaleTimeString()}`,
  ];
  if (data.toolCost > 0) {
    statusParts.push(
      `Tool spend: ${formatCurrency(data.toolCost, true)} (all time, all readable sessions; excluded from charts and totals)`,
    );
  }
  if (data.backgroundCost > 0 || data.backgroundTokens > 0) {
    statusParts.push(
      `Background model spend: ${formatCurrency(data.backgroundCost, true)} · ${plural(data.backgroundTokens, "token")} (compaction & cache warming, all time; excluded from charts)`,
    );
  }
  $("status").textContent = statusParts.join(" · ");

  $("warnings").textContent = [
    data.unsupported &&
      `${plural(data.unsupported, "session")} excluded: unsupported Pi Roam storage format. Check plugin compatibility before relying on these totals.`,
    data.failed && `${plural(data.failed, "store")} could not be checked.`,
    data.differences &&
      `${plural(data.differences, "session")} ${data.differences === 1 ? "differs" : "differ"} from the ledger. Only timestamped assistant usage is included.`,
    data.unpriced &&
      `${plural(data.unpriced, "reply", "replies")} ${data.unpriced === 1 ? "has" : "have"} no positive price. Costs may be incomplete.`,
  ]
    .filter(Boolean)
    .join(" ");

  if (!data.sessions.length) {
    $("status").textContent =
      data.unsupported || data.failed
        ? "Session usage unavailable"
        : "No readable local session stores found.";
    $("results").hidden = true;
    return () => {};
  }

  let span: Span = state.span ?? 90;
  let metric: Metric = state.metric ?? 2;
  let selected: number | null = state.selected ?? null;
  let expanded: boolean = state.expanded ?? false;

  const projectSelect = $<HTMLSelectElement>("project");
  const groupSelect = $<HTMLSelectElement>("group");
  const subInput = $<HTMLInputElement>("sub");
  const splitInput = $<HTMLInputElement>("split");

  prepared.projects.forEach((x) => projectSelect.add(new Option(x)));
  projectSelect.selectedIndex =
    state.project !== undefined
      ? prepared.projectIds.indexOf(state.project) + 1
      : 0;
  subInput.checked = state.sub ?? true;
  splitInput.checked = state.split ?? false;
  groupSelect.selectedIndex = state.group ?? 0;

  function buttons(
    id: string,
    items: readonly string[],
    active: number,
    fn: (i: number) => void,
  ) {
    $(id).replaceChildren(
      ...items.map((s, i) => {
        const b = document.createElement("button");
        b.innerHTML = s;
        b.className = i === active ? "on" : "";
        b.setAttribute("aria-pressed", String(i === active));
        b.onclick = () => fn(i);
        return b;
      }),
    );
  }

  function reset() {
    selected = null;
    expanded = false;
    render();
  }

  function renderHourly(values: readonly number[], dayCount: number) {
    const peak = Math.max(...values);
    const top = peak || 1;
    const x = (h: number) => 44 + h * 12;
    const y = (v: number) => 174 - (150 * v) / top;
    const hour = (h: number) => String(h).padStart(2, "0") + ":00";
    const label = (h: number) =>
      `${hour(h)}–${hour((h + 1) % 24)} · ${formatHourlyReading(values[h]!, metric)}`;
    const path = values
      .map((v, h) =>
        h
          ? `C${x(h) - 6} ${y(values[h - 1]!)} ${x(h) - 6} ${y(v)} ${x(h)} ${y(v)}`
          : `M${x(h)} ${y(v)}`,
      )
      .join(" ");
    const ticks = peak === 0 ? [0] : [0, 0.5, 1];
    $("bars").innerHTML = `<p>Daily average · ${LABELS[metric].toLowerCase()}</p>
    <svg viewBox="0 0 334 207" aria-label="Average usage by local hour">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".32"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map((f) => `<path d="M44 ${y(top * f)}H320" stroke="var(--line)"/><text x="38" y="${y(top * f) + 4}" text-anchor="end">${escapeHtml(formatAxisValue(peak === 0 ? 0 : top * f, metric, peak))}</text>`).join("")}
    ${[0, 4, 8, 12, 16, 20, 23].map((h) => `<text x="${x(h)}" y="196" text-anchor="middle">${hour(h).slice(0, 2)}</text>`).join("")}
    <path d="${path} L320 174 H44Z" fill="url(#shade)"/><path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2"/>
    <line id="guide" stroke="var(--accent)" stroke-dasharray="3 3" y2="174"/><circle id="cursor" r="4" fill="var(--accent)"/>
    ${values.map((v, h) => `<rect data-avg="${v}" aria-label="${escapeHtml(label(h))}" tabindex="0" x="${x(h) - 6}" y="8" width="12" height="176" fill="transparent"/>`).join("")}</svg>
    <div id="reading" aria-live="polite"></div>`;
    const show = (h: number) => {
      const guide = root.getElementById("guide");
      const cursor = root.getElementById("cursor");
      if (guide) {
        guide.setAttribute("x1", String(x(h)));
        guide.setAttribute("x2", String(x(h)));
        guide.setAttribute("y1", String(y(values[h]!)));
      }
      if (cursor) {
        cursor.setAttribute("cx", String(x(h)));
        cursor.setAttribute("cy", String(y(values[h]!)));
      }
      $("reading").textContent =
        (peak && values[h] === peak ? "Peak · " : "") + label(h);
    };
    $("bars")
      .querySelectorAll<SVGRectElement>("[data-avg]")
      .forEach((el, h) => {
        el.onpointerenter = el.onfocus = el.onclick = () => show(h);
      });
    show(values.indexOf(peak));
    $("note").textContent =
      `Local time · Averaged over ${dayCount} calendar days, including inactive days and today so far.`;
  }

  function render() {
    const groupBy = groupSelect.selectedIndex as GroupBy;
    const projectIndex = projectSelect.selectedIndex - 1;
    const view = computeView(prepared, {
      span,
      metric,
      today,
      projectIndex,
      includeSubagents: subInput.checked,
      splitProvider: splitInput.checked,
      groupBy,
      selectedDay: selected,
    });
    selected = view.selectedDay;

    Object.assign(state, {
      span,
      metric,
      selected,
      expanded,
      sub: subInput.checked,
      split: splitInput.checked,
      group: groupBy,
      project: prepared.projectIds[projectIndex],
    });

    buttons(
      "ranges",
      ["7 days", "30 days", "90 days"],
      SPANS.indexOf(span),
      (i) => {
        span = SPANS[i]!;
        reset();
      },
    );
    buttons(
      "metrics",
      LABELS.map(
        (l, i) =>
          `<small>${l}</small><strong title="${escapeHtml(formatValue(view.totals[i as Metric], i as Metric))}">${escapeHtml(formatShort(view.totals[i as Metric], i as Metric))}</strong>`,
      ),
      metric,
      (i) => {
        metric = i as Metric;
        render();
      },
    );

    $("heading").textContent = LABELS[metric] + " by day";
    $("dates").textContent = fmtDate(view.first) + " – " + fmtDate(view.today);

    const g = $("grid");
    const offset = dayOfWeek(view.first);
    const cols = Math.ceil((span + offset) / 7);
    g.style.gridTemplateColumns = `26px repeat(${cols},1fr)`;
    g.innerHTML = WEEKDAYS.map((w) => `<span>${w}</span>`).join("");
    g.style.maxWidth = Math.min(470, 32 + cols * 48) + "px";

    let hint = "Select a day to see its sessions below.";
    view.days.forEach(({ d, dayTs, value, weights }, i) => {
      const b = document.createElement("button");
      const sum = weights.reduce((x, y) => x + y, 0);
      const c = ([40, 53, 58] as const).map((base, k) =>
        sum
          ? Math.round(
              weights.reduce((s, w, j) => s + w * colors[j]![k]!, 0) / sum,
            )
          : base,
      ) as [number, number, number];
      const wIdx = dayOfWeek(d);
      b.style.cssText = `grid-area:${wIdx + 1}/${2 + Math.floor((i + offset) / 7)};--size:${Math.sqrt(value / view.maxDayValue)};--mix:${chartColor(c)}`;
      const unit =
        value === 1 ? SINGULAR_LABELS[metric] : LABELS[metric].toLowerCase();
      const msg = `${WEEKDAYS[wIdx]} ${fmtDate(d)} · ${formatValue(value, metric)} ${unit}`;
      b.title = msg;
      b.setAttribute("aria-label", msg);
      b.setAttribute("aria-pressed", String(selected === dayTs));
      if (selected === dayTs) hint = msg;
      b.onmouseenter = b.onfocus = () => ($("hover").textContent = msg);
      b.onmouseleave = b.onblur = () => ($("hover").textContent = hint);
      b.onclick = () => {
        selected = selected === dayTs ? null : dayTs;
        expanded = false;
        render();
      };
      g.append(b);
    });
    $("hover").textContent = hint;

    $("legend").innerHTML = view.models
      .map((m, i) => `<span>${dot(i)}${escapeHtml(m)}</span>`)
      .join("");

    if (groupBy === 3) {
      renderHourly(view.hourly, view.days.length);
    } else {
      $("bars").innerHTML = view.breakdown
        .map(
          (item) =>
            `<div class="item"><div class="row"><span>${item.colorIndex !== null ? dot(item.colorIndex) : ""}${escapeHtml(item.label)}</span><span class="num">${escapeHtml(formatValue(item.value, metric))}</span></div><div class="bar"><div data-percent="${item.percent}" data-color="${item.colorIndex ?? ""}"></div></div></div>`,
        )
        .join("");
      $("note").textContent =
        LABELS[metric] +
        " · full range. " +
        (metric === 0
          ? "Sessions can appear in more than one group."
          : "Bars show share of the total.");
    }

    const { selection } = view;
    const cacheLabel =
      selection.cacheHitRate === undefined
        ? "Cache hit rate unavailable"
        : `${Math.round(100 * selection.cacheHitRate)}% cache hit rate`;
    $("title").textContent = `${selected === null ? "Full range" : fmtDate(new Date(selected))} · ${plural(selection.sessionCount, "session")}`;
    $("clear").hidden = selected === null;
    $("detail").textContent = selection.replies
      ? `${plural(selection.replies, "reply", "replies")} · ${plural(selection.tokens, "token")} · ${cacheLabel} · ${formatCurrency(selection.cost)} estimated`
      : "No replies for this selection.";

    const visibleRows = selection.rows.slice(0, expanded ? Infinity : 5);
    const list = $<HTMLTableSectionElement>("list");
    list.innerHTML = visibleRows
      .map(
        (r) =>
          `<tr><td>${r.modelIndices.map(dot).join("")}<button type="button">${escapeHtml(r.title)}</button><br><small>${escapeHtml(r.project)}</small></td><td>${escapeHtml(formatValue(r.replies, 1))}</td><td>${escapeHtml(formatValue(r.tokens, 2))}</td><td>${escapeHtml(formatValue(r.cost, 3))}</td></tr>`,
      )
      .join("");
    Array.from(list.rows).forEach((row, i) => {
      const id = visibleRows[i]!.id;
      row.onclick = () => {
        close();
        openSession(id);
      };
    });

    root.querySelectorAll<HTMLElement>("[data-dot]").forEach((el) => {
      const idx = Number(el.dataset.dot);
      el.style.background = chartColor(colors[idx]!);
    });
    root.querySelectorAll<HTMLElement>("[data-percent]").forEach((el) => {
      el.style.width = `${el.dataset.percent}%`;
      const colorIdx = el.dataset.color;
      el.style.background =
        colorIdx !== undefined && colorIdx !== ""
          ? chartColor(colors[Number(colorIdx)]!)
          : "var(--accent)";
    });

    $("more").hidden = selection.sessionCount <= 5;
    $("more").textContent = expanded
      ? "Show fewer"
      : `Show all ${selection.sessionCount}`;
  }

  $("clear").onclick = reset;
  subInput.onchange = reset;
  projectSelect.onchange = reset;
  splitInput.onchange = render;
  groupSelect.onchange = render;
  $("more").onclick = () => {
    expanded = !expanded;
    render();
  };

  const onKeyDown = (event: Event) => {
    const e = event as KeyboardEvent;
    if (
      e.key.toLowerCase() !== "p" ||
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    ) {
      return;
    }
    const target = e.composedPath()[0];
    if (
      target instanceof Element &&
      target.matches(
        "select,textarea,[contenteditable=true],input:not([type=checkbox])",
      )
    ) {
      return;
    }
    splitInput.click();
  };
  keyTarget?.addEventListener("keydown", onKeyDown);

  render();
  return () => {
    keyTarget?.removeEventListener("keydown", onKeyDown);
  };
}
