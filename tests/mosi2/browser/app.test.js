import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test, { after, before } from "node:test";
import { chromium } from "playwright";
import { BASE, createPreview } from "../../../scripts/mosi2/serve.mjs";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const reference = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const SHOTS = new URL("../../../test-output/", import.meta.url).pathname;
const SIZES = { desktop: [1366, 900], tablet: [820, 1180], mobile: [320, 720] };
let server; let browser; let url;

before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createPreview();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}${BASE}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

/** Opens the app, and fails the test on any console output or page error. */
async function open(t, options = {}, setup = async () => {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: "light", ...options });
  const page = await context.newPage();
  page.problems = [];
  page.requests = [];
  page.on("console", (m) => page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  page.on("request", (r) => page.requests.push(r));
  await setup(page);
  await page.goto(url);
  await page.waitForSelector("html.ready");
  t.after(() => context.close());
  return page;
}
const load = async (page, id) => { await page.selectOption("#example", id); await page.click("#load-example"); };
const calculate = (page) => page.click("button.primary");
const headline = (page) => page.textContent("#result-body .headline");

test("nothing is preselected, and an empty form lists what is missing", async (t) => {
  const page = await open(t);
  assert.equal(await page.locator("input:checked").count(), 0);
  await calculate(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), "error-summary");
  assert.equal(await headline(page), "No result yet");
  assert.equal(await page.locator("#print").isDisabled(), true);
  await page.click("#error-summary button >> nth=1");
  assert.equal(await page.evaluate(() => document.activeElement.name), "adult");
  assert.deepEqual(page.problems, []);
});

test("examples, stale results and reset", async (t) => {
  const page = await open(t);
  for (const [id, want] of [["liver", "Stage I"], ["three", "Stage III"], ["dialysis", "Stage IV"], ["gaps", "Stage I, II or III"]]) {
    await load(page, id);
    assert.match(await page.textContent("#example-badge"), /^Fictional example/);
    await calculate(page);
    assert.equal(await headline(page), want);
    assert.ok(await page.locator("#results-title").evaluate((n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), "result is on screen");
  }
  await page.fill("#input-bmiDirect", "41");
  assert.equal(await headline(page), "No result yet");
  assert.match(await page.textContent("#print-summary"), /No current result/);
  assert.match(await page.textContent("#example-badge"), /^Edited/);
  await page.click("#reset");
  assert.equal(await page.locator("input:checked").count(), 0);
  assert.equal(await page.locator("#example-badge").isVisible(), false);
  assert.deepEqual(page.problems, []);
});

test("choosing a treatment does not change the stage", async (t) => {
  const page = await open(t);
  await load(page, "three");
  for (const [task, eq] of [["stage"], ["surgery", "EQ01"], ["medication", "EQ16"]]) {
    await page.check(`[name=task][value=${task}]`);
    if (eq) await page.selectOption("#equation", eq);
    await calculate(page);
    assert.equal(await headline(page), "Stage III");
    if (eq) assert.match(await page.textContent("#result-body"), /Not available/);
    assert.equal(await page.locator(".probability").count(), 0);
  }
});

test("switching BMI method and hiding follow-ups clears old values", async (t) => {
  const page = await open(t);
  await load(page, "dialysis");
  await page.check("[name=bmiMethod][value=metric]");
  await page.check("[name=bmiMethod][value=direct]");
  assert.equal(await page.inputValue("#input-bmiDirect"), "");
  await page.check("[name=dialysis][value=none]");
  await page.check("[name=dialysis][value=established]");
  assert.equal(await page.locator("[name=recovery]:checked").count(), 0);
  assert.equal(await page.locator("#field-dialysisDays").isVisible(), false);
});

test("correcting UACR clears the Si0 conflict", async (t) => {
  const page = await open(t);
  await load(page, "liver");
  await page.check("[name=uacr][value=positive]");
  await calculate(page);
  assert.match(await page.textContent("#error-siReviewer"), /Si0 conflicts/);
  await page.check("[name=uacr][value=not_positive]");
  assert.equal(await page.locator("#error-siReviewer").isVisible(), false);
  assert.equal(await page.locator("#error-summary").isVisible(), false);
});

test("keyboard only", async (t) => {
  const page = await open(t);
  await page.keyboard.press("Tab");
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Skip/);
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "calc-title");
  await load(page, "liver");
  await page.focus("#input-bmiDirect");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.name), "htn");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("[name=htn]:checked").getAttribute("value"), "not_established");
  await page.focus("button.primary");
  await page.keyboard.press("Enter");
  assert.equal(await headline(page), "Stage I");
  assert.match(await page.textContent("#status"), /Stage I/);
});

test("a synthetic model shows the full scoring path", async (t) => {
  const body = `export const APPROVED_MODELS = ${JSON.stringify({ EQ02: reference.model })};`;
  const page = await open(t, {}, (p) => p.route("**/approved-models.js", (r) => r.fulfill({ contentType: "text/javascript", body })));
  await load(page, "liver");
  await page.check("[name=task][value=surgery]");
  await page.selectOption("#equation", "EQ02");
  await calculate(page);
  assert.match(await page.textContent("#result-body"), /Synthetic value one is required/);
  await page.fill("#input-p_x1", "42");
  await page.check("[name=p_group][value=b]");
  await calculate(page);
  const want = reference.scoring.find((c) => c.stage === "I" && c.values.x1 === 42 && c.values.sbp === null && c.values.group === "a");
  assert.ok(want, "fixture case exists");
  await page.check("[name=p_group][value=a]");
  await calculate(page);
  assert.equal(await page.textContent("#result-body .probability"), `${(want.probability * 100).toFixed(1)}%`);
  const summary = await page.textContent("#print-summary");
  for (const part of [/fallback of 126 mmHg was used/, /Synthetic value one42 units/, /Not observed; 126 mmHg used/, /Synthetic groupGroup A/]) assert.match(summary, part);
});

test("case values stay out of requests, addresses and storage", async (t) => {
  const page = await open(t);
  await load(page, "three");
  await page.fill("#input-bmiDirect", "43.217");
  const before = page.requests.length;
  await calculate(page);
  await page.click('nav a[href="#methods"]');
  await page.click('nav a[href="#calculator"]');
  assert.equal(await headline(page), "Stage III", "inputs survive in-app navigation");
  assert.equal(page.requests.length, before);
  assert.ok(page.requests.every((r) => r.method() === "GET" && r.url().startsWith(url)));
  assert.equal(new URL(page.url()).search, "");
  const stored = await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length]);
  assert.deepEqual(stored, [0, 0, "", 0]);
  await page.reload();
  await page.waitForSelector("html.ready");
  assert.equal(await page.inputValue("#input-bmiDirect"), "");
  assert.deepEqual(page.problems, []);
});

test("refresh and back work on every view", async (t) => {
  const page = await open(t);
  for (const v of ["methods", "evidence", "about"]) {
    await page.click(`nav a[href="#${v}"]`);
    await page.waitForSelector(`#view-${v}`, { state: "visible" });
    await page.reload();
    assert.equal(await page.locator(`#view-${v}`).isVisible(), true);
  }
  await page.goBack();
  await page.waitForSelector("#view-evidence:not([hidden])");
  assert.equal(await page.locator("#availability tr").count(), 17);
});

test("print summary holds the case and nothing else", async (t) => {
  const page = await open(t);
  await load(page, "gaps");
  await calculate(page);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("main").isVisible(), false);
  const text = await page.innerText("#print-summary");
  for (const part of ["Stage I, II or III", "36.4 kg/m²", "Fictional example", "Unresolved evidence", "Not for clinical decision-making", "AMENDED_ALT_A"]) assert.ok(text.includes(part), part);
  await page.pdf({ path: `${SHOTS}research-summary.pdf`, format: "Letter" });
});

for (const [name, [width, height]] of Object.entries(SIZES)) {
  for (const colorScheme of ["light", "dark"]) {
    test(`layout and accessibility: ${name}, ${colorScheme}`, async (t) => {
      const page = await open(t, { viewport: { width, height }, colorScheme });
      await load(page, "dialysis");
      await page.check("[name=task][value=surgery]");
      await page.selectOption("#equation", "EQ06");
      await calculate(page);
      await page.addScriptTag({ content: axeSource }).catch(() => page.evaluate(axeSource));
      for (const view of ["calculator", "methods", "evidence", "about"]) {
        await page.click(`nav a[href="#${view}"]`);
        await page.waitForSelector(`#view-${view}`, { state: "visible" });
        const { wide, issues } = await page.evaluate(async () => ({
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          issues: (await window.axe.run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
        }));
        assert.equal(wide, 0, `${view} scrolls sideways`);
        assert.deepEqual(issues, [], view);
        if (view === "calculator") await page.screenshot({ path: `${SHOTS}${name}-${colorScheme}.png`, fullPage: true });
      }
    });
  }
}

test("text at 200% does not overflow", async (t) => {
  const page = await open(t, { viewport: { width: 1280, height: 900 } });
  await load(page, "gaps");
  await calculate(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const clipped = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((n) => n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0
    && getComputedStyle(n).display !== "inline" && !n.closest(".visually-hidden, select")).map((n) => n.className || n.id || n.tagName));
  assert.deepEqual(clipped, []);
});
