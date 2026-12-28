export const styles = `
  * {
    box-sizing: border-box;
  }
  :host([hidden]){display:none} :host {display:block;
    margin: auto;
    max-width: 980px;
    font: 14px/1.5 system-ui;
    padding: clamp(12px, 3vw, 30px);
    --muted: var(--semantic-color-text-secondary);
    --line: var(--semantic-color-border-primary);
    --accent: var(--semantic-color-text-positive);
    --selected: color-mix(in srgb, var(--accent) 7%, transparent);
    --track: color-mix(in srgb, var(--semantic-color-text-primary) 9%, var(--semantic-color-background-surface));
  }
  header,
  .row,
  nav,
  .legend {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  small,
  p,
  summary,
  .legend {
    color: var(--muted);
    font-size: 12px;
  }
  small,
  b,
  strong,
  .num {
    font-variant-numeric: tabular-nums;
  }
  h1 {
    font-size: 26px;
    letter-spacing: -1px;
    margin: 4px 0 15px;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  label,
  button,
  select,
  summary {
    cursor: pointer;
  }
  select,
  button {
    background: transparent;
    color: inherit;
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px 11px;
  }
  select {
    background: var(--semantic-color-background-surface);
  }
  nav {
    justify-content: start;
    gap: 4px;
  }
  nav button {
    font-size: 12px;
  }
  button:hover,
  button:focus-visible {
    outline: 1px solid var(--semantic-color-text-primary);
  }
  button.on {
    color: var(--accent);
    background: var(--selected);
    border-color: var(--accent);
  }
  .tag {
    color: var(--semantic-color-text-warning);
    letter-spacing: 0.6px;
    font: 11px monospace;
    border: 1px solid var(--semantic-color-border-warning);
    border-radius: 20px;
    padding: 4px 10px;
  }
  .metrics,
  .split {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin: 16px 0;
  }
  .metrics button {
    text-align: left;
    padding: 13px;
  }
  .metrics strong {
    display: block;
    font-size: clamp(19px, 3vw, 26px);
    font-weight: 550;
    letter-spacing: -0.6px;
  }
  .split {
    grid-template-columns: 1.28fr 1fr;
  }
  section {
    background: var(--semantic-color-background-surface);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 16px;
    min-width: 0;
  }
  #grid {
    display: grid;
    gap: 4px;
    align-items: center;
    font-size: 10px;
    color: var(--muted);
    margin: 18px auto;
    max-width: 470px;
  }
  #grid button {
    width: 100%;
    padding: 0;
    aspect-ratio: 1;
    border: 0;
    border-radius: 4px;
    max-width: 29px;
    justify-self: center;
  }
  #grid button {
    background: var(--track);
    display: grid;
    place-items: center;
  }
  #grid button::before {
    content: "";
    width: 100%;
    aspect-ratio: 1;
    border-radius: 4px;
    background: var(--mix);
    transform: scale(var(--size));
    pointer-events: none;
  }
  #grid button[aria-pressed="true"] {
    outline: 2px solid var(--semantic-color-text-primary);
    outline-offset: 1px;
  }
  .legend {
    justify-content: start;
    gap: 6px 13px;
  }
  .dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 3px;
    margin-right: 6px;
  }
  .bar {
    height: 6px;
    background: var(--track);
    border-radius: 6px;
    margin-top: 6px;
  }
  .bar div {
    height: 100%;
    border-radius: 6px;
  }
  .item {
    margin: 14px 0;
    font-size: 13px;
  }
  #hover {
    font: 12px/1.6 monospace;
    color: var(--accent);
    min-height: 39px;
    margin-top: 12px;
  }
  .num {
    font: 13px monospace;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  td,
  th {
    padding: 9px 0 9px 12px;
    text-align: right;
    border-bottom: 1px solid var(--line);
  }
  th {
    font-size: 11px;
    font-weight: 400;
    color: var(--muted);
  }
  td:first-child,
  th:first-child {
    text-align: left;
  }
  .scroll {
    overflow: auto;
  }
  summary {
    margin-top: 16px;
  }
  input {
    accent-color: var(--accent);
  }
  @media (max-width: 720px) {
    .split {
      grid-template-columns: 1fr;
    }
    .metrics {
      grid-template-columns: 1fr 1fr;
    }
    section {
      padding: 12px;
    }
    #grid {
      gap: 3px;
    }
    td,
    th {
      padding-right: 10px;
      white-space: nowrap;
    }
  }
  #list tr {
    cursor: pointer;
  }
  #list tr:hover,
  #list tr:focus-within {
    background: var(--selected);
  }
  #list button {
    border: 0;
    padding: 2px;
    color: var(--accent);
    font: inherit;
  }
#list button {background:transparent;text-align:left;white-space:normal;overflow-wrap:anywhere} #list td:first-child{padding-left:0;min-width:140px;padding-right:10px} #list button:hover{text-decoration:underline} .item span,.legend span {overflow-wrap:anywhere} #bars{max-height:380px;overflow:auto} #warnings{color:var(--semantic-color-text-warning)} #project{max-width:180px}
#bars svg{width:100%;display:block;font:11px system-ui;fill:var(--muted)}#reading{color:var(--accent);font-variant-numeric:tabular-nums}#more{margin-top:10px}header>small{letter-spacing:2px} #grid span{grid-column:1}
`;
export const layout = `
<header>
  <small>PI ROAM / ACTIVITY</small
  ><nav><button id="refresh">Refresh</button><button id="close">Close</button></nav>
</header>
<h1>Session breakdown</h1><p id="status"></p><p id="warnings" role="status"></p>
<div id="results">
<header>
  <nav id="ranges"></nav>
  <nav>
    <label title="Shortcut: P"
      ><input id="split" type="checkbox" aria-keyshortcuts="P" /> Split by
      provider</label
    >
    <select aria-label="Project" id="project">
      <option>All projects</option></select
    ><label><input id="sub" type="checkbox" checked /> Include subagents</label>
  </nav>
</header>
<div class="metrics" id="metrics"></div>
<div class="split">
  <section>
    <header>
      <h2 id="heading"></h2>
      <small id="dates"></small>
    </header>
    <div id="grid"></div>
    <div class="legend" id="legend"></div>
    <div id="hover" aria-live="polite"></div>
  </section>
  <section>
    <header>
      <h2>Breakdown</h2>
      <select aria-label="Group by" id="group">
        <option>Model</option>
        <option>Project</option>
        <option>Weekday</option>
        <option>Time of day</option>
        <option>Agent</option>
      </select>
    </header>
    <div id="bars"></div>
    <p id="note"></p>
  </section>
</div>
<section>
  <header>
    <h2 id="title"></h2>
    <button id="clear">Show full range</button>
  </header>
  <p id="detail"></p>
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>Session / project</th>
          <th>Replies</th>
          <th>Tokens</th>
          <th>Est. cost</th>
        </tr>
      </thead>
      <tbody id="list"></tbody>
    </table>
  </div>
  <button id="more"></button>
</section>
<details>
  <summary>Counting rules & data source</summary>
  <p>
    Local Pi Roam sessions you can read. Archived sessions are excluded. Dates use your
    local time zone. Sessions count distinct parent sessions with at least one
    assistant reply in the interval. A session can appear on multiple days or in
    multiple groups. Replies count assistant messages, including tool calls, but
    not tool results or user prompts.
  </p>
  <p>
    Tokens include input, output, cache reads and writes. Reasoning is already
    part of output. Costs use recorded provider totals or USD catalog estimates, not subscription
    charges. Color weights use each model’s selected metric, with square area
    proportional to the daily value in every view. The busiest day fills its
    cell. Select a day to inspect it below.
  </p>
</details>
</div>
`;
