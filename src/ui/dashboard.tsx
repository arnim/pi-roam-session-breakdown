import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Snapshot } from "../../contract.ts";
import {
  computeView,
  dayOfWeek,
  type ComputedView,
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
} from "../analytics/analytics.ts";
import { useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  Dropdown,
  Modal,
} from "@earendil-works/elanor-react";
import css from "./dashboard.module.css";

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
const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

type Props = {
  data?: Snapshot;
  error: string | null;
  state: DashboardState;
  setState: (state: DashboardState) => void;
  refresh: () => void;
  close: () => void;
  openSession: (id: SessionId) => void;
};

export function BreakdownModal({
  data,
  error,
  state,
  setState,
  refresh,
  close,
  openSession,
}: Props) {
  return (
    <Modal.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Modal.Portal>
        <Modal.Backdrop />
        <Modal.Viewport>
          <Modal.Popup
            className={css.panel}
            onKeyDown={(e) => {
              if (
                !data ||
                e.key.toLowerCase() !== "p" ||
                e.repeat ||
                e.metaKey ||
                e.ctrlKey ||
                e.altKey ||
                e.defaultPrevented ||
                (e.target as Element).closest(
                  '[role="combobox"],[role="listbox"],input,textarea,[contenteditable=true]',
                )
              )
                return;
              setState({ ...state, split: !state.split });
            }}
          >
            <header className={css.row}>
              <Modal.Title>Session breakdown</Modal.Title>
              <div className={css.actions}>
                {(data || error) && (
                  <Button hierarchy="secondary" onClick={refresh}>
                    {error ? "Retry" : "Refresh"}
                  </Button>
                )}
                <Button hierarchy="secondary" onClick={close}>
                  Close
                </Button>
              </div>
            </header>
            {data ? (
              <Results
                data={data}
                state={state}
                setState={setState}
                openSession={(id) => {
                  close();
                  openSession(id);
                }}
              />
            ) : (
              <Modal.Description role="status">
                {error ?? "Reading local sessions…"}
              </Modal.Description>
            )}
          </Modal.Popup>
        </Modal.Viewport>
      </Modal.Portal>
    </Modal.Root>
  );
}

function Picker({
  label,
  items,
  index,
  change,
}: {
  label: string;
  items: readonly string[];
  index: number;
  change: (i: number) => void;
}) {
  return (
    <Dropdown.Root
      items={items.map((label, value) => ({ label, value }))}
      value={index}
      onValueChange={(i) => {
        if (i != null) change(i);
      }}
    >
      <Dropdown.Trigger aria-label={label} className={css.pick}>
        <Dropdown.Value />
        <Dropdown.Icon />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Positioner>
          <Dropdown.Popup>
            <Dropdown.List>
              {items.map((name, i) => (
                <Dropdown.Item key={i} value={i}>
                  <Dropdown.ItemIndicator />
                  <Dropdown.ItemText>{name}</Dropdown.ItemText>
                </Dropdown.Item>
              ))}
            </Dropdown.List>
          </Dropdown.Popup>
        </Dropdown.Positioner>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

type ResultsProps = Required<
  Pick<Props, "data" | "state" | "setState" | "openSession">
>;
function Results({ data, state, setState, openSession }: ResultsProps) {
  const prepared = useMemo(() => prepareData(data), [data]);
  const colors = useMemo(
    () => palette(Math.max(prepared.routes.length, prepared.names.length)),
    [prepared],
  );
  const updated = useMemo(() => new Date(), [data]);
  const today = useMemo(() => {
    const day = new Date(updated);
    day.setHours(0, 0, 0, 0);
    return day;
  }, [updated]);
  const statusParts = [
    "Local Pi Roam",
    `${plural(data.sessions.length, "readable session")}`,
    `Updated ${updated.toLocaleTimeString()}`,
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

  const warnings = [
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

  const {
    span = 90,
    metric = 2,
    group = 0,
    sub = true,
    split = false,
    expanded = false,
  } = state;
  const projectIndex =
    state.project === undefined
      ? -1
      : prepared.projectIds.indexOf(state.project);
  const view = useMemo(
    () =>
      computeView(prepared, {
        today,
        span,
        metric,
        projectIndex,
        includeSubagents: sub,
        splitProvider: split,
        groupBy: group,
        selectedDay: state.selected ?? null,
      }),
    [
      prepared,
      today,
      span,
      metric,
      projectIndex,
      sub,
      split,
      group,
      state.selected,
    ],
  );
  const { selection, selectedDay: selected } = view;
  const update = (patch: DashboardState) => setState({ ...state, ...patch });
  const reset = (patch: DashboardState) =>
    update({ selected: null, expanded: false, ...patch });
  const dot = (i: number) => (
    <i
      key={i}
      className={css.dot}
      style={{ background: chartColor(colors[i]!) }}
    />
  );
  const cacheLabel =
    selection.cacheHitRate === undefined
      ? "Cache hit rate unavailable"
      : `${Math.round(100 * selection.cacheHitRate)}% cache hit rate`;

  return (
    <>
      <div>
        <Modal.Description>
          {data.sessions.length
            ? statusParts.join(" · ")
            : data.unsupported || data.failed
              ? "Session usage unavailable"
              : "No readable local session stores found."}
        </Modal.Description>
        {warnings && (
          <p className={css.warning} role="status">
            {warnings}
          </p>
        )}
      </div>
      {!!data.sessions.length && (
        <>
          <div className={css.row}>
            <div className={css.actions} role="group" aria-label="Date range">
              {SPANS.map((n) => (
                <Button
                  key={n}
                  hierarchy={span === n ? "primary" : "secondary"}
                  aria-pressed={n === span}
                  onClick={() => reset({ span: n })}
                >
                  {n} days
                </Button>
              ))}
            </div>
            <label title="Shortcut: P">
              <Checkbox.Root
                checked={split}
                aria-keyshortcuts="P"
                onCheckedChange={(split) => update({ split })}
              >
                <Checkbox.Indicator />
              </Checkbox.Root>
              Split by provider
            </label>
            <Picker
              label="Project"
              items={["All projects", ...prepared.projects]}
              index={projectIndex + 1}
              change={(i) => reset({ project: prepared.projectIds[i - 1] })}
            />
            <label>
              <Checkbox.Root
                checked={sub}
                onCheckedChange={(sub) => reset({ sub })}
              >
                <Checkbox.Indicator />
              </Checkbox.Root>
              Include subagents
            </label>
          </div>
          <div className={css.metrics}>
            {LABELS.map((label, i) => (
              <Button
                hierarchy="secondary"
                key={label}
                aria-pressed={i === metric}
                onClick={() => update({ metric: i as Metric })}
              >
                <span>
                  <small>{label}</small>
                  <strong title={formatValue(view.totals[i]!, i as Metric)}>
                    {formatShort(view.totals[i]!, i as Metric)}
                  </strong>
                </span>
              </Button>
            ))}
          </div>
          <div className={css.split}>
            <section>
              <header className={css.row}>
                <h2>{LABELS[metric]} by day</h2>
                <small>
                  {fmtDate(view.first)} – {fmtDate(view.today)}
                </small>
              </header>
              <Calendar
                view={view}
                colors={colors}
                metric={metric}
                select={(selected) => reset({ selected })}
              />
              <div className={css.legend}>
                {view.models.map((m, i) => (
                  <span key={i}>
                    {dot(i)}
                    {m}
                  </span>
                ))}
              </div>
            </section>
            <section>
              <header className={css.row}>
                <h2>Breakdown</h2>
                <Picker
                  label="Group by"
                  items={[
                    "Model",
                    "Project",
                    "Weekday",
                    "Time of day",
                    "Agent",
                  ]}
                  index={group}
                  change={(i) => update({ group: i as GroupBy })}
                />
              </header>
              {group === 3 ? (
                <Hourly
                  key={`${span}-${metric}-${projectIndex}-${sub}`}
                  values={view.hourly}
                  metric={metric}
                  dayCount={view.days.length}
                />
              ) : (
                <>
                  <div className={css.bars}>
                    {view.breakdown.map((item, i) => (
                      <div className={css.item} key={i}>
                        <div className={css.row}>
                          <span>
                            {item.colorIndex !== null && dot(item.colorIndex)}
                            {item.label}
                          </span>
                          <span>{formatValue(item.value, metric)}</span>
                        </div>
                        <div className={css.bar}>
                          <div
                            style={{
                              width: `${item.percent}%`,
                              background:
                                item.colorIndex === null
                                  ? "var(--accent)"
                                  : chartColor(colors[item.colorIndex]!),
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p>
                    {LABELS[metric]} · full range.{" "}
                    {metric === 0
                      ? "Sessions can appear in more than one group."
                      : "Bars show share of the total."}
                  </p>
                </>
              )}
            </section>
          </div>
          <section>
            <header className={css.row}>
              <h2>
                {selected === null ? "Full range" : fmtDate(new Date(selected))}{" "}
                · {plural(selection.sessionCount, "session")}
              </h2>
              {selected !== null && (
                <Button hierarchy="secondary" onClick={() => reset({})}>
                  Show full range
                </Button>
              )}
            </header>
            <p>
              {selection.replies
                ? `${plural(selection.replies, "reply", "replies")} · ${plural(selection.tokens, "token")} · ${cacheLabel} · ${formatCurrency(selection.cost)} estimated`
                : "No replies for this selection."}
            </p>
            <div className={css.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>Session / project</th>
                    <th>Replies</th>
                    <th>Tokens</th>
                    <th>Est. cost</th>
                  </tr>
                </thead>
                <tbody>
                  {selection.rows.slice(0, expanded ? Infinity : 5).map((r) => (
                    <tr key={r.id} onClick={() => openSession(r.id)}>
                      <td>
                        {r.modelIndices.map(dot)}
                        <Button hierarchy="tertiary">{r.title}</Button>
                        <br />
                        <small>{r.project}</small>
                      </td>
                      <td>{formatValue(r.replies, 1)}</td>
                      <td>{formatValue(r.tokens, 2)}</td>
                      <td>{formatValue(r.cost, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {selection.sessionCount > 5 && (
              <Button
                hierarchy="secondary"
                onClick={() => update({ expanded: !expanded })}
              >
                {expanded ? "Show fewer" : `Show all ${selection.sessionCount}`}
              </Button>
            )}
          </section>
          <details>
            <summary>Counting rules & data source</summary>
            <p>
              Local Pi Roam sessions you can read. Archived sessions are
              excluded. Dates use your local time zone. Sessions count distinct
              parent sessions with at least one assistant reply in the interval.
              A session can appear on multiple days or in multiple groups.
              Replies count assistant messages, including tool calls, but not
              tool results or user prompts.
            </p>
            <p>
              Tokens include input, output, cache reads and writes. Reasoning is
              already part of output. Costs use recorded provider totals or USD
              catalog estimates, not subscription charges. Color weights use
              each model’s selected metric, with square area proportional to the
              daily value in every view. The busiest day fills its cell. Select
              a day to inspect it below.
            </p>
          </details>
        </>
      )}
    </>
  );
}
function Calendar({
  view,
  metric,
  colors,
  select,
}: {
  view: ComputedView;
  metric: Metric;
  colors: [number, number, number][];
  select: (ts: number | null) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const offset = dayOfWeek(view.first);
  const cols = Math.ceil((view.days.length + offset) / 7);
  const days = view.days.map(({ d, dayTs, value, weights }, i) => {
    const sum = weights.reduce((x, y) => x + y, 0);
    const c = ([40, 53, 58] as const).map((base, k) =>
      sum
        ? Math.round(
            weights.reduce((s, w, j) => s + w * colors[j]![k]!, 0) / sum,
          )
        : base,
    ) as [number, number, number];
    const wIdx = dayOfWeek(d);
    const unit =
      value === 1 ? SINGULAR_LABELS[metric] : LABELS[metric].toLowerCase();
    const msg = `${WEEKDAYS[wIdx]} ${fmtDate(d)} · ${formatValue(value, metric)} ${unit}`;

    return {
      dayTs,
      msg,
      cell: (
        <button
          key={dayTs}
          style={{
            gridArea: `${wIdx + 1}/${2 + Math.floor((i + offset) / 7)}`,
          }}
          title={msg}
          aria-label={msg}
          aria-pressed={view.selectedDay === dayTs}
          onMouseEnter={() => setHover(dayTs)}
          onFocus={() => setHover(dayTs)}
          onMouseLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onClick={() => select(view.selectedDay === dayTs ? null : dayTs)}
        >
          <span
            style={{
              transform: `scale(${Math.sqrt(value / view.maxDayValue)})`,
              background: chartColor(c),
            }}
          />
        </button>
      ),
    };
  });
  return (
    <>
      <div
        className={css.grid}
        style={{
          gridTemplateColumns: `max-content repeat(${cols},minmax(0,1fr))`,
          maxWidth: `${Math.min(30, 2 + cols * 3)}rem`,
        }}
      >
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
        {days.map((day) => day.cell)}
      </div>
      <div className={css.hint} aria-live="polite">
        {days.find((d) => d.dayTs === (hover ?? view.selectedDay))?.msg ??
          "Select a day to see its sessions below."}
      </div>
    </>
  );
}
function Hourly({
  values,
  dayCount,
  metric,
}: {
  values: readonly number[];
  dayCount: number;
  metric: Metric;
}) {
  const [active, setActive] = useState<number | null>(null);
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

  const current = active ?? values.indexOf(peak);
  return (
    <>
      <p>Daily average · {LABELS[metric].toLowerCase()}</p>
      <svg
        className={css.hourly}
        viewBox="0 0 334 207"
        aria-label="Average usage by local hour"
      >
        <defs>
          <linearGradient id="shade" x2="0" y2="1">
            <stop stopColor="var(--accent)" stopOpacity=".32" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((f) => (
          <g key={f}>
            <path d={`M44 ${y(top * f)}H320`} stroke="var(--line)" />
            <text x="38" y={y(top * f) + 4} textAnchor="end">
              {formatAxisValue(peak === 0 ? 0 : top * f, metric, peak)}
            </text>
          </g>
        ))}
        {[0, 4, 8, 12, 16, 20, 23].map((h) => (
          <text key={h} x={x(h)} y="196" textAnchor="middle">
            {hour(h).slice(0, 2)}
          </text>
        ))}
        <path d={`${path} L320 174 H44Z`} fill="url(#shade)" />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" />
        <line
          x1={x(current)}
          x2={x(current)}
          stroke="var(--accent)"
          strokeDasharray="3 3"
          y2="174"
        />
        <circle
          cx={x(current)}
          cy={y(values[current]!)}
          r="4"
          fill="var(--accent)"
        />
        {values.map((_, h) => (
          <rect
            key={h}
            aria-label={label(h)}
            tabIndex={0}
            x={x(h) - 6}
            y="8"
            width="12"
            height="176"
            fill="transparent"
            onPointerEnter={() => setActive(h)}
            onFocus={() => setActive(h)}
            onClick={() => setActive(h)}
          />
        ))}
      </svg>
      <div className={css.hint} aria-live="polite">
        {peak && values[current] === peak ? "Peak · " : ""}
        {label(current)}
      </div>
      <p>
        Local time · Averaged over {dayCount} calendar days, including inactive
        days and today so far.
      </p>
    </>
  );
}
