// Documentation only. This loads the dashboard UI, never the Pi Roam server or its data.
const { chromium } = require("playwright");
const { buildSync } = require("esbuild");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const now = "2026-06-28T22:30:00Z";
function demo() {
  let seed = 729;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const projects = ["Field guide", "Observatory", "Kitchen notes", "Wayfinder"];
  const titles = [
    [
      "Index the wildflower illustrations",
      "Add a printable trail checklist",
      "Sketch a species comparison table",
      "Organize the autumn bird survey",
    ],
    [
      "Chart the summer meteor showers",
      "Check moonrise times for July",
      "Polish the constellation viewer",
      "Label the southern sky map",
    ],
    [
      "Scale the sourdough recipe",
      "Build a seasonal produce calendar",
      "Convert the pantry list to metric",
      "Plan a citrus tasting",
    ],
    [
      "Add ferry times to the island map",
      "Compare cycling routes along the coast",
      "Improve the offline map legend",
      "Trace a walking route through the old town",
    ],
  ];
  const models = ["Claude Sonnet", "Gemini Pro", "GPT-5"];
  const sessions = [];
  for (let d = 89; d >= 0; d--) {
    const midnight = Date.parse(now.slice(0, 10) + "T00:00:00Z") - d * 86400000;
    const weekend = new Date(midnight).getUTCDay() % 6 === 0;
    if (d !== 3 && random() < (weekend ? 0.36 : 0.06)) continue;
    const main = Math.floor(random() * 3),
      count = d === 3 ? 4 : 1 + Math.floor(random() * (weekend ? 2 : 4));
    for (let n = 0; n < count; n++) {
      const p = (n + d) % 4,
        id = `sample-${d}-${n}`,
        modelIndex = random() < 0.72 ? main : Math.floor(random() * 3);
      const start = [
        6, 7, 8, 9, 9, 10, 10, 10, 11, 12, 13, 14, 15, 15, 16, 17, 18, 19, 20,
        21,
      ][Math.floor(random() * 20)];
      const replies = Array.from(
        { length: 5 + Math.floor(random() * 34) },
        (_, i) => {
          const agent = i > 0 && random() < 0.16,
            m = agent ? (modelIndex + 1) % 3 : modelIndex;
          const provider =
            m === 2 && n % 2 ? "Azure" : ["Anthropic", "Google", "OpenAI"][m];
          const input = 350 + Math.floor(random() * 1400),
            output = 150 + Math.floor(random() * 850),
            cacheRead = 700 + i * 310,
            cacheWrite = m === 0 ? 300 : 0;
          const cost =
            ((input * 2 + output * 8 + cacheRead * 0.25 + cacheWrite * 2.5) *
              [1.2, 0.7, 1][m]) /
            1e6;
          return {
            at: midnight + start * 3600000 + i * 120000,
            agent,
            model: models[m],
            provider,
            input,
            output,
            cacheRead,
            cacheWrite,
            cost,
          };
        },
      );
      sessions.push({
        id,
        title: titles[p][Math.floor(random() * 4)],
        projectId: `project-${p}`,
        project: projects[p],
        replies,
      });
    }
  }
  return {
    sessions,
    failed: 0,
    unsupported: 0,
    differences: 0,
    toolCost: 0,
    backgroundCost: 0,
    backgroundTokens: 0,
    unpriced: 0,
  };
}
async function capture() {
  const files = buildSync({
    stdin: {
      contents: `
 import {useState} from 'react';
 import {createRoot} from 'react-dom/client';
 import '@earendil-works/design-tokens/pi.css';
 import '@earendil-works/elanor-fonts/niphra-sans.css';
 import '@earendil-works/elanor-react/elanor.min.css';
 import {BreakdownModal} from './src/ui/dashboard.tsx';
 const root=createRoot(document.querySelector('main'));let generation=0;
 export function mount(data){
 function Demo(){const [state,setState]=useState({});const [open, toggle]=useState(true);
 return open && <BreakdownModal data={data} state={state} setState={setState} error={null} close={()=>toggle(false)} refresh={()=>{window.refreshed=true}} openSession={id=>{window.opened=id}}/>}
 root.render(<Demo key={++generation}/>)}
 `,
      resolveDir: join(__dirname, ".."),
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    globalName: "ui",
    outdir: "demo",
    write: false,
    jsx: "automatic",
    loader: { ".woff2": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 980, height: 1700 },
      deviceScaleFactor: 2,
      locale: "en-GB",
      timezoneId: "UTC",
      offline: true,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.clock.setFixedTime(new Date(now));
    await page.setContent(
      '<!doctype html><body style="margin:0"><main></main></body>',
    );
    await page.addStyleTag({
      content:
        files.find((f) => f.path.endsWith(".css")).text +
        `\n:root{--semantic-font-family-ui:var(--primitive-font-family-sans-serif)}*{box-sizing:border-box}body{font:var(--semantic-typography-ui-primary);background:var(--semantic-color-background-canvas)}`,
    });
    await page.addScriptTag({
      content: files.find((f) => f.path.endsWith(".js")).text,
    });
    await page.evaluate((data) => ui.mount(data), demo());
    const panel = page.getByRole("dialog");
    await panel.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const days = panel.locator("section button[aria-pressed]");
    const button = (name) => panel.getByRole("button", { name });
    const pick = async (name, item) => {
      await panel.getByRole("combobox", { name }).click();
      await page.getByRole("option", { name: item }).click();
    };
    const checkWidth = async () =>
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const capturePanel = async (name) => {
      await page.mouse.move(0, 0);
      await page.getByRole("listbox").waitFor({ state: "hidden" });
      await page.evaluate(() =>
        Promise.all(
          document.getAnimations().map((animation) => animation.finished),
        ),
      );
      assert.equal(await days.count(), 90);
      await checkWidth();
      if (process.argv.includes("--check")) return;
      const first = await panel.locator("section").first().boundingBox();
      const last = await panel.locator("section").last().boundingBox();
      const y =
        name === "overview"
          ? Math.floor((await panel.boundingBox()).y) - 4
          : Math.floor(first.y) - 8;
      const bottom =
        name === "overview" ? first.y + first.height : last.y + last.height;
      await page.screenshot({
        animations: "disabled",
        path: join(__dirname, "screenshots", name + ".png"),
        clip: { x: 0, y, width: 980, height: Math.ceil(bottom) + 16 - y },
      });
    };
    await page.emulateMedia({ colorScheme: "light" });
    const light = await panel.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    assert.match(
      await panel.evaluate((el) => getComputedStyle(el).fontFamily),
      /Niphra Sans/,
    );
    await capturePanel("overview");
    await button(/Replies/).click();
    await pick("Group by", "Time of day");
    await days.nth(86).click();
    assert.equal(await panel.locator("tbody tr").count(), 4);
    await capturePanel("hourly");
    await page.emulateMedia({ colorScheme: "dark" });
    assert.notEqual(
      await panel.evaluate((el) => getComputedStyle(el).backgroundColor),
      light,
    );
    await button("Show full range").click();
    await button("Show all").click();
    await button("Show fewer").click();
    await button("7 days").click();
    assert.equal(await days.count(), 7);
    await button("90 days").click();
    await page.keyboard.press("p");
    assert.ok(
      await panel
        .getByRole("checkbox", { name: "Split by provider" })
        .isChecked(),
    );
    await panel.getByRole("checkbox", { name: "Include subagents" }).click();
    await pick("Project", "Observatory");
    await pick("Group by", "Model");
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "125%"),
    );
    assert.equal(
      await panel.evaluate((el) => getComputedStyle(el).fontSize),
      "20px",
    );
    for (const width of [820, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await checkWidth();
    }
    await button("Refresh").click();
    assert.ok(await page.evaluate(() => window.refreshed));
    await panel.locator("tbody button").first().click();
    assert.ok(await page.evaluate(() => window.opened));
    await panel.waitFor({ state: "hidden" });
    await page.evaluate((data) => ui.mount(data), demo());
    await panel.waitFor();
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
capture().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
