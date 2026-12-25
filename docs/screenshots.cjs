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
  const code = buildSync({
    entryPoints: [join(__dirname, "..", "dashboard.ts")],
    bundle: true,
    format: "iife",
    globalName: "ui",
    write: false,
    tsconfigRaw: {},
  }).outputFiles[0].text;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 980, height: 1400 },
      deviceScaleFactor: 2,
      locale: "en-GB",
      timezoneId: "UTC",
      offline: true,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date(now));
    await page.setContent(
      '<!doctype html><body style="margin:0"><main></main></body>',
    );
    await page.addScriptTag({ content: code });
    await page.evaluate(
      (data) =>
        ui.mount(
          document.querySelector("main").attachShadow({ mode: "open" }),
          data,
          () => {},
          {},
          () => {},
          () => {},
        ),
      demo(),
    );
    const capturePanel = async (name) => {
      await page.mouse.move(0, 0);
      assert.equal(await page.locator("#grid button").count(), 90);
      assert.equal(await page.locator("#warnings").textContent(), "");
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      // Use complementary crops: controls and heatmap, then the day and its sessions.
      const panels = await page.locator(".split").boundingBox();
      const table = await page.locator("section").last().boundingBox();
      const y = name === "overview" ? 0 : Math.floor(panels.y) - 16;
      const bottom =
        name === "overview" ? panels.y + panels.height : table.y + table.height;
      await page.screenshot({
        path: join(__dirname, "screenshots", name + ".png"),
        clip: { x: 0, y, width: 980, height: Math.ceil(bottom) + 16 - y },
      });
    };
    await capturePanel("overview");
    await page.locator("#metrics button").nth(1).click();
    await page.locator("#group").selectOption({ index: 3 });
    await page.locator("#grid button").nth(86).click();
    assert.equal(await page.locator("#list tr").count(), 4);
    await capturePanel("hourly");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
capture().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
