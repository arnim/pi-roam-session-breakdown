import { cacheHitRate } from "./cache.ts";
import { layout, styles } from "./layout.ts";
export function mount(root, data, openSession, state, refresh, close) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  root.adoptedStyleSheets = [sheet];
  root.innerHTML = layout;

  const $ = (id) => root.getElementById(id),
    sessions = new Map(data.sessions.map((s) => [s.id, s])),
    unique = (a) => [...new Set(a)].sort(),
    all = data.sessions.flatMap((s) => s.replies),
    names = unique(all.map((r) => r.model)),
    route = (r) => r.model + " · " + r.provider,
    routes = unique(all.map(route)),
    projectIds = unique(data.sessions.map((s) => s.projectId)),
    projects = projectIds.map(
      (id) => data.sessions.find((s) => s.projectId === id).project,
    ),
    escape = (s) =>
      String(s)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;"),
    colors = [
      [98, 230, 191],
      [255, 172, 105],
      [165, 148, 255],
      [101, 180, 255],
      [246, 129, 181],
    ],
    week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    labels = ["Active sessions", "Replies", "Tokens", "Est. cost"],
    today = new Date();
  today.setHours(0, 0, 0, 0);
  function shift(d, i) {
    let x = new Date(d);
    x.setDate(x.getDate() + i);
    return x;
  }
  const fmt = (d) =>
      d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
    dow = (d) => (d.getDay() + 6) % 7,
    day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
    rgb = (c) => "rgb(" + c.join(",") + ")",
    dot = (i) => `<i class=dot data-dot="${i}"></i>`;
  for (let i = colors.length; i < Math.max(routes.length, names.length); i++)
    colors.push(
      [0, 2, 4].map((phase) =>
        Math.round(165 + 86 * Math.cos(i * 2.4 + phase)),
      ),
    );
  const events = data.sessions.flatMap((s) =>
    s.replies.map((r) => ({
      ...r,
      id: s.id,
      p: projectIds.indexOf(s.projectId),
      model: names.indexOf(r.model),
      route: routes.indexOf(route(r)),
      t: new Date(r.at),
    })),
  );
  $("close").onclick = close;
  $("refresh").onclick = refresh;
  $("status").textContent =
    `Local Pi Roam · ${data.sessions.length} readable session${data.sessions.length === 1 ? "" : "s"} · Updated ${new Date().toLocaleTimeString()}`;
  if (data.toolCost > 0) {
    const cost = data.toolCost.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 6,
    });
    $("status").textContent +=
      ` · Tool spend: ${cost} (all time, all readable sessions; excluded from charts and totals)`;
  }
  $("warnings").textContent = [
    data.unsupported &&
      `${data.unsupported} session(s) excluded: unsupported Pi Roam storage format. Check plugin compatibility before relying on these totals.`,
    data.failed && `${data.failed} stores could not be checked.`,
    data.differences &&
      `${data.differences} sessions differ from the ledger. Only timestamped assistant usage is included.`,
    data.unpriced &&
      `${data.unpriced} replies have no positive price. Costs may be incomplete.`,
  ]
    .filter(Boolean)
    .join(" ");
  if (!data.sessions.length) {
    $("status").textContent =
      data.unsupported || data.failed
        ? "Session usage unavailable"
        : "No readable local session stores found.";
    $("results").hidden = true;
    root.host.parentElement.onkeydown = null;
    return;
  }
  function stats(a) {
    return [
      new Set(a.map((e) => e.id)).size,
      a.length,
      a.reduce(
        (s, e) => s + e.input + e.output + e.cacheRead + e.cacheWrite,
        0,
      ),
      a.reduce((s, e) => s + e.cost, 0),
    ];
  }
  let span = state.span ?? 90,
    metric = state.metric ?? 2,
    selected = state.selected ?? null,
    expanded = state.expanded ?? false;
  const format = (v, i = metric) =>
      i === 3 ? "$" + v.toFixed(2) : v.toLocaleString("en-US"),
    short = (v, i = metric) =>
      i === 3
        ? format(v, i)
        : v.toLocaleString("en-US", {
            notation: "compact",
            maximumFractionDigits: 2,
          }),
    val = (a) => stats(a)[metric];
  projects.forEach((x) => $("project").add(new Option(x)));
  function buttons(id, items, active, fn) {
    $(id).replaceChildren(
      ...items.map((s, i) => {
        let b = document.createElement("button");
        b.innerHTML = s;
        b.className = i === active ? "on" : "";
        b.setAttribute("aria-pressed", i === active);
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
  function hourly(days) {
    const values = Array.from(
      { length: 24 },
      (_, h) =>
        days.reduce(
          (s, d) => s + val(d.rows.filter((e) => e.t.getHours() === h)),
          0,
        ) / days.length,
    );
    const peak = Math.max(...values),
      top = peak || 1,
      x = (h) => 44 + h * 12,
      y = (v) => 174 - (150 * v) / top;
    const hour = (h) => String(h).padStart(2, "0") + ":00";
    const display = (v) =>
      (metric === 3 ? "$" : "") +
      v.toLocaleString("en-US", {
        maximumFractionDigits: metric === 3 ? 4 : 2,
      });
    const label = (h) =>
      `${hour(h)}–${hour((h + 1) % 24)} · ${display(values[h])}`;
    const path = values
      .map((v, h) =>
        h
          ? `C${x(h) - 6} ${y(values[h - 1])} ${x(h) - 6} ${y(v)} ${x(h)} ${y(v)}`
          : `M${x(h)} ${y(v)}`,
      )
      .join(" ");
    $("bars").innerHTML =
      `<p>Daily average · ${labels[metric].toLowerCase()}</p>
    <svg viewBox="0 0 334 207" aria-label="Average usage by local hour">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#94efd1" stop-opacity=".32"/><stop offset="1" stop-color="#94efd1" stop-opacity="0"/></linearGradient></defs>
    ${[0, 0.5, 1].map((f) => `<path d="M44 ${y(top * f)}H320" stroke="#354549"/><text x="38" y="${y(top * f) + 4}" text-anchor="end">${(top * f).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 })}</text>`).join("")}
    ${[0, 4, 8, 12, 16, 20, 23].map((h) => `<text x="${x(h)}" y="196" text-anchor="middle">${hour(h).slice(0, 2)}</text>`).join("")}
    <path d="${path} L320 174 H44Z" fill="url(#shade)"/><path d="${path}" fill="none" stroke="#94efd1" stroke-width="2"/>
    <line id="guide" stroke="#94efd1" stroke-dasharray="3 3" y2="174"/><circle id="cursor" r="4" fill="#94efd1"/>
    ${values.map((v, h) => `<rect data-avg="${v}" aria-label="${label(h)}" tabindex="0" x="${x(h) - 6}" y="8" width="12" height="176" fill="transparent"/>`).join("")}</svg>
    <div id="reading" aria-live="polite"></div>`;
    function show(h) {
      for (const attr of ["x1", "x2"]) $("guide").setAttribute(attr, x(h));
      $("guide").setAttribute("y1", y(values[h]));
      $("cursor").setAttribute("cx", x(h));
      $("cursor").setAttribute("cy", y(values[h]));
      $("reading").textContent =
        (peak && values[h] === peak ? "Peak · " : "") + label(h);
    }
    $("bars")
      .querySelectorAll("[data-avg]")
      .forEach(
        (el, h) =>
          (el.onpointerenter = el.onfocus = el.onclick = () => show(h)),
      );
    show(values.indexOf(peak));
    $("note").textContent =
      `Local time · Averaged over ${days.length} calendar days, including inactive days and today so far.`;
  }
  $("project").selectedIndex = projectIds.indexOf(state.project) + 1;
  $("sub").checked = state.sub ?? true;
  $("split").checked = state.split ?? false;
  $("group").selectedIndex = state.group ?? 0;
  function render() {
    Object.assign(state, {
      span,
      metric,
      selected,
      expanded,
      sub: $("sub").checked,
      split: $("split").checked,
      group: $("group").selectedIndex,
      project: projectIds[$("project").selectedIndex - 1],
    });
    const split = $("split").checked,
      key = (e) => (split ? (e.route ?? e.model) : e.model),
      models = split ? routes : names;
    let first = shift(today, 1 - span),
      a = events.filter(
        (e) =>
          e.t >= first &&
          e.t < shift(today, 1) &&
          (!$("project").selectedIndex ||
            e.p === $("project").selectedIndex - 1) &&
          ($("sub").checked || !e.agent),
      ),
      total = stats(a);
    buttons(
      "ranges",
      ["7 days", "30 days", "90 days"],
      [7, 30, 90].indexOf(span),
      (i) => {
        span = [7, 30, 90][i];
        reset();
      },
    );
    buttons(
      "metrics",
      labels.map(
        (l, i) =>
          `<small>${l}</small><strong title="${format(total[i], i)}">${short(total[i], i)}</strong>`,
      ),
      metric,
      (i) => {
        metric = i;
        render();
      },
    );
    $("heading").textContent = labels[metric] + " by day";
    $("dates").textContent = fmt(first) + " – " + fmt(today);
    let days = Array.from({ length: span }, (_, i) => {
        let d = shift(first, i),
          rows = a.filter((e) => day(e.t) === +d);
        return { d, rows, v: val(rows) };
      }),
      max = Math.max(1e-10, ...days.map((x) => x.v)),
      g = $("grid"),
      offset = dow(first),
      cols = Math.ceil((span + offset) / 7);
    g.style.gridTemplateColumns = `26px repeat(${cols},1fr)`;
    g.innerHTML = week.map((w, i) => `<span>${w}</span>`).join("");
    g.style.maxWidth = Math.min(470, 32 + cols * 48) + "px";
    let hint = "Select a day to see its sessions below.";
    days.forEach(({ d, rows, v }, i) => {
      let b = document.createElement("button"),
        weights = models.map((_, j) => val(rows.filter((e) => key(e) === j))),
        sum = weights.reduce((x, y) => x + y, 0),
        c = [40, 53, 58].map((base, k) =>
          sum
            ? Math.round(
                weights.reduce((s, w, j) => s + w * colors[j][k], 0) / sum,
              )
            : base,
        );
      b.style.cssText = `grid-area:${dow(d) + 1}/${2 + Math.floor((i + offset) / 7)};--size:${Math.sqrt(v / max)};--mix:${rgb(c)}`;
      let msg =
        week[dow(d)] +
        " " +
        fmt(d) +
        " · " +
        format(v) +
        " " +
        (v === 1
          ? ["active session", "reply", "token", "est. cost"][metric]
          : labels[metric].toLowerCase());
      b.title = msg;
      b.setAttribute("aria-label", msg);
      b.setAttribute("aria-pressed", selected === +d);
      if (selected === +d) hint = msg;
      b.onmouseenter = b.onfocus = () => ($("hover").textContent = msg);
      b.onmouseleave = b.onblur = () => ($("hover").textContent = hint);
      b.onclick = () => {
        selected = selected === +d ? null : +d;
        expanded = false;
        render();
      };
      g.append(b);
    });
    $("hover").textContent = hint;
    $("legend").innerHTML = models
      .map((m, i) => `<span>${dot(i)}${escape(m)}</span>`)
      .join("");
    let idx = $("group").selectedIndex,
      keys = [models, projects, week, null, ["Main", "Subagent"]][idx],
      bucket = (e) => [key(e), e.p, dow(e.t), null, +e.agent][idx];
    if (idx === 3) hourly(days);
    else {
      $("bars").innerHTML = keys
        .map((k, i) => {
          let v = val(a.filter((e) => bucket(e) === i));
          return `<div class=item><div class=row><span>${idx === 0 ? dot(i) : ""}${escape(k)}</span><span class=num>${format(v)}</span></div><div class=bar><div data-percent="${(100 * v) / (total[metric] || 1)}"></div></div></div>`;
        })
        .join("");
      $("note").textContent =
        labels[metric] +
        " · full range. " +
        (metric === 0
          ? "Sessions can appear in more than one group."
          : "Bars show share of the total.");
    }
    let rows = selected === null ? a : a.filter((e) => day(e.t) === selected),
      ids = [...new Set(rows.map((e) => e.id))],
      s = stats(rows),
      hitRate = cacheHitRate(rows),
      cacheLabel =
        hitRate === undefined
          ? "Cache hit rate unavailable"
          : `${Math.round(100 * hitRate)}% cache hit rate`;
    $("title").textContent =
      (selected === null ? "Full range" : fmt(new Date(selected))) +
      " · " +
      ids.length +
      " sessions";
    $("clear").hidden = selected === null;
    $("detail").textContent = rows.length
      ? `${format(s[1], 1)} replies · ${format(s[2], 2)} tokens · ${cacheLabel} · ${format(s[3], 3)} estimated`
      : "No replies for this selection.";
    let sets = ids
      .map((id) => rows.filter((e) => e.id === id))
      .sort((x, y) => val(y) - val(x) || y[0].t - x[0].t);
    $("list").innerHTML = sets
      .slice(0, expanded ? Infinity : 5)
      .map(
        (r) =>
          `<tr><td>${[...new Set(r.map(key))].map(dot).join("")}<button type="button">${escape(sessions.get(r[0].id).title)}</button><br><small>${escape(projects[r[0].p])}</small></td>${stats(
            r,
          )
            .slice(1)
            .map((v, i) => `<td>${format(v, i + 1)}</td>`)
            .join("")}</tr>`,
      )
      .join("");
    Array.from($("list").rows).forEach((row, i) => {
      const id = sets[i][0].id;
      row.onclick = () => {
        close();
        openSession(id);
      };
    });
    root
      .querySelectorAll("[data-dot]")
      .forEach((el) => (el.style.background = rgb(colors[el.dataset.dot])));
    root.querySelectorAll("[data-percent]").forEach((el, i) => {
      el.style.width = el.dataset.percent + "%";
      el.style.background = idx === 0 ? rgb(colors[i]) : "var(--accent)";
    });
    $("more").hidden = ids.length <= 5;
    $("more").textContent = expanded ? "Show fewer" : "Show all " + ids.length;
  }
  $("clear").onclick = $("sub").onchange = $("project").onchange = reset;
  $("split").onchange = $("group").onchange = render;
  root.host.parentElement.onkeydown = (e) => {
    if (
      e.key.toLowerCase() === "p" &&
      !e.repeat &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !e
        .composedPath()[0]
        .matches(
          "select,textarea,[contenteditable=true],input:not([type=checkbox])",
        )
    ) {
      $("split").click();
    }
  };
  $("more").onclick = () => {
    expanded = !expanded;
    render();
  };
  render();
}
