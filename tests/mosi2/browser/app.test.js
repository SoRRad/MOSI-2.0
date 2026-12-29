import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { inflateSync } from "node:zlib";
import test, { after, before } from "node:test";
import * as playwright from "playwright";
import { EXAMPLES } from "../../../mosi2/assets/js/app/examples.js";
import { BASE, createPreview } from "../../../scripts/mosi2/serve.mjs";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const reference = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const SHOTS = new URL("../../../test-output/", import.meta.url).pathname;
/* BROWSER=firefox or webkit runs the same tests there. A test marked chromiumOnly needs a feature only Chromium offers to Playwright. */
const BROWSER = process.env.BROWSER || "chromium";
const chromiumOnly = { skip: BROWSER === "chromium" ? false : "needs Chromium" };
const WIDTHS = [320, 375, 390, 768, 820, 1280, 1440];
let server; let browser; let url;

before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createPreview();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}${BASE}`;
  browser = await playwright[BROWSER].launch();
});
after(async () => { await browser?.close(); server?.close(); });

/** Opens the app. Any console output or page error fails the test. */
async function open(t, options = {}, setup = async () => {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: "light", ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.problems = [];
  page.requests = [];
  page.on("console", (m) => page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  page.on("request", (r) => page.requests.push(r));
  await setup(page);
  await page.goto(url);
  await page.waitForSelector("html.ready");
  t.after(async () => { await context.close(); assert.deepEqual(page.problems, []); });
  return page;
}
const load = async (page, id) => { await page.selectOption("#example", id); await page.click("#load-example"); };
const headline = (page) => page.textContent("#result-body .headline");
const pick = (page, name, value) => page.check(`[name="${name}"][value="${value}"]`);
const active = (page) => page.evaluate(() => document.activeElement.name || document.activeElement.id || document.activeElement.textContent);
const settled = (page, text) => page.waitForFunction((x) => document.querySelector("#result-body .headline").textContent === x, text);
const withModel = (models) => (p) => p.route("**/approved-models.js", (r) => r.fulfill({
  contentType: "text/javascript", body: `export const APPROVED_MODELS = ${JSON.stringify(models)};` }));

test("nothing clinical is preselected, and the result lists what is left", async (t) => {
  const page = await open(t);
  assert.deepEqual(await page.locator("input:checked").evaluateAll((n) => n.map((x) => x.value).filter(Boolean)), ["direct"]);
  assert.equal(await headline(page), "7 answers left");
  assert.equal(await page.locator("#print").isDisabled(), true);
  assert.equal(await page.locator("#labs").evaluate((n) => n.open), false);
  await page.click("#result-body button >> nth=1");
  assert.equal(await active(page), "bmiDirect");
});

test("with no models there is no equation picker and no manual Si field", async (t) => {
  const page = await open(t);
  await load(page, "ordinary");
  assert.equal(await page.textContent("#model-note"), "Staging is available. Outcome probabilities are not enabled in this release.");
  assert.equal(await page.locator("#section-prediction").isVisible(), false);
  assert.equal(await page.locator("#view-calculator").getByText(/EQ\d\d|reviewer/i).count(), 0);
});

test("a complete case typed by hand, with the shortest route", async (t) => {
  const page = await open(t);
  await pick(page, "adult", "yes");
  await page.fill("#input-bmiDirect", "37");
  for (const id of ["htn", "lipids", "osa", "glycemia"]) await pick(page, id, "not_established");
  assert.equal(await headline(page), "1 answer left");
  await pick(page, "organReview", "none");
  assert.equal(await headline(page), "Stage I");
  await pick(page, "organReview", "enter");
  assert.match(await headline(page), /answers left/);
  assert.equal(await page.locator("#field-microvascular").isVisible(), false, "not asked without type 2 diabetes");
  await pick(page, "organReview", "unknown");
  assert.equal(await headline(page), "Stage I, III or IV");
  assert.equal(await page.locator("#progress-organ").textContent(), "Complete");
});

test("changing an answer removes the old result at once", async (t) => {
  const page = await open(t);
  await load(page, "ordinary");
  await page.focus("#input-bmiDirect");
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  assert.equal(await headline(page), "Updating…");
  assert.equal(await page.locator("#copy").isDisabled(), true);
  assert.match(await page.textContent("#print-summary"), /no result to print/);
  await settled(page, "1 answer left");
  assert.equal(await page.textContent("#status"), "The result was removed because an answer changed.");
  await page.keyboard.press("Tab");
  await page.waitForSelector("#error-bmiDirect:not([hidden])");
  assert.match(await page.textContent("#error-bmiDirect"), /from 10 to 150/);
  await page.fill("#input-bmiDirect", "29.99");
  await settled(page, "Outside scope");
  assert.match(await page.textContent("#example-badge"), /^Edited from a fictional example/);
});

test("hidden answers are cleared, including nested ones", async (t) => {
  const page = await open(t);
  await load(page, "kidneyGraft");
  await pick(page, "organReview", "none");
  assert.equal(await headline(page), "Stage I");
  await pick(page, "organReview", "enter");
  await pick(page, "dialysis", "maintenance");
  assert.equal(await page.locator("[name=recovery]:checked, [name=dialysisRecency]:checked, [name=graft]:checked").count(), 0);
  await page.check("[name=bmiMethod][value=metric]");
  await page.check("[name=bmiMethod][value=direct]");
  assert.equal(await page.inputValue("#input-bmiDirect"), "");
});

test("contradictory answers are explained and block the result", async (t) => {
  const page = await open(t);
  await load(page, "dialysis");
  await page.fill("#input-dialysisDays", "60");
  await page.keyboard.press("Tab");
  await page.waitForSelector("#error-dialysisDays:not([hidden])");
  assert.match(await page.textContent("#error-dialysisDays"), /does not match/);
  assert.equal(await headline(page), "1 answer left");
  await page.fill("#input-dialysisDays", "45");
  await settled(page, "Stage IV");
});

test("the click that leaves an invalid number still counts", async (t) => {
  const page = await open(t);
  await page.fill("#input-bmiDirect", "360");
  await page.waitForTimeout(400);
  await page.locator("#section-metabolic").evaluate((n) => n.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await page.locator('[name=htn][value=not_established]').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  assert.equal(await page.locator("[name=htn]:checked").getAttribute("value"), "not_established");
  await page.waitForSelector("#error-bmiDirect:not([hidden])");
});

test("clear all asks first, then removes answers and the example label", async (t) => {
  const page = await open(t);
  await load(page, "ordinary");
  await pick(page, "htn", "unknown");
  await page.click("#reset");
  assert.equal(await active(page), "confirm-keep");
  await page.keyboard.press("Escape");
  assert.equal(await headline(page), "Stage I");
  await page.click("#reset");
  await page.click("#confirm-clear");
  assert.equal(await page.locator("#field-htn input:checked").count(), 0);
  assert.equal(await page.locator("#example-badge").isVisible(), false);
  assert.equal(await page.inputValue("#example"), "");
  assert.equal(await headline(page), "7 answers left");
});

test("every information button works by keyboard and closes with Escape", async (t) => {
  const page = await open(t);
  await load(page, "dialysis");
  await pick(page, "dialysisRecency", "beyond");
  await page.selectOption("#input-transplant", "kidney");
  await page.locator("#labs > summary").click();
  const buttons = page.locator("button.info:visible");
  assert.equal(await buttons.count(), 19);
  for (const b of await buttons.all()) {
    const name = await b.getAttribute("aria-label");
    assert.match(name, /^About \S/);
    const box = await b.boundingBox();
    assert.ok(box.width >= 32 && box.height >= 32, name);
    await b.focus();
    await page.keyboard.press("Enter");
    const panel = page.locator(`#${await b.getAttribute("aria-controls")}`);
    assert.equal(await panel.evaluate((n) => n === document.activeElement), true, name);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.equal(await panel.locator("details p").isVisible(), true, name);
    const inside = await panel.evaluate((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
    assert.ok(inside, `${name} fits the screen`);
    const covers = await b.evaluate((n, id) => document.getElementById(id).getBoundingClientRect().top < n.previousElementSibling.getBoundingClientRect().bottom, await b.getAttribute("aria-controls"));
    assert.equal(covers, false, `${name} leaves its label readable`);
    await page.keyboard.press("Escape");
    assert.equal(await panel.isVisible(), false);
    assert.equal(await b.evaluate((n) => n === document.activeElement), true, "focus returns");
  }
});

test("information opens on hover without moving focus, and stays while the pointer is on it", async (t) => {
  const page = await open(t);
  await page.focus("#input-bmiDirect");
  await page.hover('button[aria-label="About hypertension"]');
  const panel = page.locator("#help-htn");
  await panel.waitFor({ state: "visible" });
  assert.equal(await active(page), "bmiDirect");
  await panel.hover();
  await page.waitForTimeout(500);
  assert.equal(await panel.isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await panel.isVisible(), false);
  assert.equal(await active(page), "bmiDirect");
  await page.hover('button[aria-label="About hypertension"]');
  await panel.waitFor({ state: "visible" });
  await page.mouse.move(700, 5);
  await panel.waitFor({ state: "hidden" });
});

test("information opens by tap, and only one at a time", async (t) => {
  const page = await open(t, { viewport: { width: 390, height: 844 }, hasTouch: true, ...(BROWSER === "firefox" ? {} : { isMobile: true }) });
  for (const topic of ["hypertension", "diabetes or prediabetes"]) {
    const b = page.locator(`button[aria-label="About ${topic}"]`);
    const box = await b.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
    await b.tap();
    /* The browser may deliver the click a moment after the tap. The panel must then open and stay open. */
    await page.getByRole("dialog", { name: `About ${topic}` }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".info-panel:visible").count(), 1, topic);
  }
  await page.tap("#title-metabolic");
  await page.locator(".info-panel:visible").waitFor({ state: "detached" });
});

test("opening another information panel does not move the page", async (t) => {
  const page = await open(t, { viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const press of ["tap", "click"]) {
    await page.locator('button[aria-label="About hypertension"]')[press]();
    await page.getByRole("dialog", { name: "About hypertension" }).waitFor();
    const next = page.locator('button[aria-label="About diabetes or prediabetes"]');
    await next.evaluate((n) => n.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.waitForTimeout(100);
    const before = await page.evaluate(() => scrollY);
    await next[press]();
    await page.getByRole("dialog", { name: "About diabetes or prediabetes" }).waitFor();
    await page.waitForTimeout(500);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 5, press);
    await page.keyboard.press("Escape");
  }
});

test("keyboard navigation to the other pages starts at the top and does not jump", async (t) => {
  for (const width of [390, 1280]) {
    const page = await open(t, { viewport: { width, height: 844 }, reducedMotion: "reduce" });
    for (const view of ["how-it-works", "evidence"]) {
      await page.focus(`nav a[href="#${view}"]`);
      await page.keyboard.press("Enter");
      await page.waitForSelector(`#view-${view}`, { state: "visible" });
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => scrollY), 0, `${view} at ${width}`);
    }
  }
});

test("keyboard only: skip link, whole case and result links", async (t) => {
  const page = await open(t);
  await page.keyboard.press("Tab");
  assert.match(await active(page), /Skip/);
  await page.keyboard.press("Enter");
  assert.match(await active(page), /Obesity severity stage/);
  await page.focus("[name=adult]");
  await page.keyboard.press("Space");
  await page.focus("#input-bmiDirect");
  await page.keyboard.type("47");
  for (const id of ["htn", "lipids", "osa", "glycemia", "organReview"]) {
    await page.focus(`[name=${id}]`);
    await page.keyboard.press("Space");
  }
  await settled(page, "Stage II");
  assert.equal(await page.textContent("#status"), "Result: Stage II.");
  await page.focus("#field-lipids input");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("[name=lipids]:checked").getAttribute("value"), "not_established");
});

test("the result link opens the question that would settle the stage", async (t) => {
  const page = await open(t);
  await load(page, "graftUnknown");
  await page.locator("#result-body button.link").first().click();
  assert.equal(await active(page), "graft");
});

test("the mobile strip shows the stage, leads to the result, and never covers focus", async (t) => {
  const page = await open(t, { viewport: { width: 375, height: 667 }, reducedMotion: "reduce" });
  await load(page, "kidneyGraft");
  assert.equal(await page.textContent("#strip-text"), "Stage III");
  await page.focus("[name=adult]:checked");
  for (let i = 0; i < 45; i += 1) {
    await page.keyboard.press("Tab");
    const hidden = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const a = document.activeElement; const strip = document.getElementById("strip");
      if (strip.contains(a) || strip.classList.contains("away") || a === document.body) return false;
      return a.getBoundingClientRect().bottom > strip.getBoundingClientRect().top + 1;
    });
    assert.equal(hidden, false, await active(page));
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForSelector("#strip:not(.away)");
  await page.click("#strip button");
  assert.equal(await active(page), "results");
  await page.waitForSelector("#strip.away", { state: "attached" });
});

test("on a laptop the result stays in view while answering", async (t) => {
  const page = await open(t, { viewport: { width: 1280, height: 720 } });
  await load(page, "ordinary");
  await page.waitForSelector("#strip.away", { state: "attached" });
  await page.locator("#labs").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => ["strip-text", "results-title"].some((id) => {
    const n = document.getElementById(id); const r = n.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(n).visibility === "visible";
  }));
  assert.ok(seen);
});

test("a synthetic model: treatment, outcome, inputs, fallback and result", async (t) => {
  const page = await open(t, {}, withModel({ EQ02: reference.model }));
  await load(page, "ordinary");
  await pick(page, "x_modality", "surgery");
  assert.equal(await headline(page), "Stage I", "treatment does not change the stage");
  await page.locator("[name=x_name]").first().check();
  assert.match(await page.textContent("#result-body"), /Not calculated/);
  assert.match(await page.textContent("#result-body"), /Confirm that the evidence/);
  await page.check("[name=cutoff]");
  await page.fill("#input-p_x1", "42");
  await pick(page, "p_group", "a");
  assert.equal(await page.locator("#input-p_bmi").count(), 0, "BMI is not asked twice");
  assert.equal(await page.locator("#result-body .probability").count(), 1);
  const summary = await page.textContent("#print-summary");
  for (const part of [/fallback of 126 mmHg was used/, /Synthetic value one42 units/, /Not observed; 126 mmHg used/, /Synthetic groupGroup A/]) assert.match(summary, part);
  await page.fill("#input-p_sbp", "abc");
  assert.equal(await headline(page), "Updating…", "the old result goes at the first keystroke");
  await settled(page, "Stage I");
  assert.equal(await page.locator("#result-body .probability").count(), 0, "an unreadable value never becomes the fallback");
  assert.match(await page.textContent("#result-body"), /Not calculated/);
  await page.fill("#input-p_sbp", "");
  await settled(page, "Stage I");
  await pick(page, "organReview", "unknown");
  assert.match(await page.textContent("#result-body"), /needs one exact stage/);
  await page.click("#reset");
  await page.click("#confirm-clear");
  assert.equal(await page.locator("#section-prediction").isVisible(), false);
});

test("changing the equation never leaves the previous probability on screen", async (t) => {
  const other = structuredClone({ ...reference.model, equationId: "EQ04" });
  other.predictors.find((p) => p.name === "group").levels = [{ value: "a", label: "Group A" }, { value: "z", label: "Group Z" }];
  other.terms.forEach((x) => x.factors.forEach((f) => { if (f.level === "b") f.level = "z"; }));
  const page = await open(t, {}, withModel({ EQ02: reference.model, EQ04: other }));
  await load(page, "ordinary");
  await pick(page, "x_modality", "surgery");
  await page.locator("[name=x_name]").first().check();
  await pick(page, "x_months", "12");
  await page.check("[name=cutoff]");
  await page.fill("#input-p_x1", "42");
  await pick(page, "p_group", "b");
  assert.equal(await page.locator("#result-body .probability").count(), 1);
  assert.match(await page.textContent("#status"), /Research probability: \d/);
  assert.match(await page.textContent("#example-badge"), /^Edited/);
  await pick(page, "x_months", "24");
  assert.equal(await page.locator("#result-body .probability").count(), 0);
  assert.match(await page.textContent("#result-body"), /Synthetic group is required/);
  assert.match(await page.textContent("#status"), /not calculated/);
  assert.equal(await page.inputValue("#input-p_x1"), "42", "entries with the same meaning are kept");
});

test("Tier 1 is offered, never chosen silently", async (t) => {
  const models = {};
  for (const id of ["EQ01", "EQ02"]) models[id] = { ...reference.model, equationId: id };
  const page = await open(t, {}, withModel(models));
  await load(page, "ordinary");
  await pick(page, "x_modality", "surgery");
  await page.locator("[name=x_name]").first().check();
  assert.equal(await page.locator("[name=x_tier]:checked").count(), 0);
  await pick(page, "x_tier", "Tier 2");
  await page.check("[name=cutoff]");
  await pick(page, "p_group", "a");
  assert.match(await page.textContent("#result-body"), /EQ01/);
  await page.getByRole("button", { name: "Switch to the Tier 1 equation" }).click();
  assert.equal(await page.locator("[name=x_tier]:checked").getAttribute("value"), "Tier 1");
  assert.match(await page.textContent("#result-body"), /EQ02/);
});

test("copy gives the same summary, only on request", chromiumOnly, async (t) => {
  const page = await open(t, { permissions: ["clipboard-read", "clipboard-write"] });
  await load(page, "ckd");
  await page.click("#copy");
  await page.getByText("Summary copied.").waitFor();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of ["Fictional example", "Stage III", "No urine albumin result is needed", "36.2 kg/m²", "App 0.2.1"]) assert.ok(text.includes(part), part);
});

test("case values stay out of requests, addresses and storage", async (t) => {
  const page = await open(t);
  const before = page.requests.length;
  await load(page, "ckd");
  await page.fill("#input-bmiDirect", "43.217");
  await settled(page, "Stage III");
  await page.click('nav a[href="#how-it-works"]');
  await page.click('nav a[href="#calculator"]');
  assert.equal(await headline(page), "Stage III", "answers survive in-app navigation");
  assert.equal(page.requests.length, before);
  assert.ok(page.requests.every((r) => r.method() === "GET" && r.url().startsWith(url)));
  assert.equal(new URL(page.url()).search, "");
  const stored = await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length]);
  assert.deepEqual(stored, [0, 0, "", 0]);
  await page.reload();
  await page.waitForSelector("html.ready");
  assert.equal(await page.inputValue("#input-bmiDirect"), "");
});

test("refresh, back and old addresses work", async (t) => {
  const page = await open(t);
  for (const v of ["how-it-works", "evidence"]) {
    await page.click(`nav a[href="#${v}"]`);
    await page.waitForSelector(`#view-${v}`, { state: "visible" });
    await page.reload();
    await page.waitForSelector(`#view-${v}`, { state: "visible" });
  }
  assert.equal(await page.locator("#availability tr").count(), 17);
  await page.goBack();
  await page.waitForSelector("#view-how-it-works", { state: "visible" });
  await page.goto(`${url}#about`);
  await page.waitForSelector("#view-evidence", { state: "visible" });
});

test("the printed summary holds the case and nothing else", async (t) => {
  const page = await open(t, { colorScheme: "dark" });
  await load(page, "graftUnknown");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("#print-summary").evaluate((n) => getComputedStyle(n).display), "block", "grid items split and overlap at page ends");
  assert.equal(await page.locator("main").isVisible(), false);
  const text = await page.innerText("#print-summary");
  for (const part of ["Stage I or IV", "38.4 kg/m²", "Fictional example", "What would settle it", "Not for clinical decision-making", "AMENDED_ALT_A"]) assert.ok(text.includes(part), part);
  assert.equal(await page.locator("#print-summary button").count(), 0);
});

for (const width of WIDTHS) {
  for (const colorScheme of ["light", "dark"]) {
    test(`layout and accessibility: ${width}px, ${colorScheme}`, async (t) => {
      const page = await open(t, { viewport: { width, height: 850 }, colorScheme, reducedMotion: "reduce" });
      await page.evaluate(axeSource);
      const check = async (name) => {
        const { wide, issues } = await page.evaluate(async () => ({
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          issues: (await window.axe.run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
        }));
        assert.equal(wide, 0, `${name} scrolls sideways`);
        assert.deepEqual(issues, [], name);
      };
      await check("empty form");
      await load(page, "graftUnknown");
      await page.locator("#labs > summary").click();
      await page.locator("#evidence-details summary").click();
      await check("full form");
      await page.click('button[aria-label="About stroke or TIA"]');
      await check("help open");
      await page.keyboard.press("Escape");
      for (const view of ["how-it-works", "evidence"]) {
        await page.click(`nav a[href="#${view}"]`);
        await page.waitForSelector(`#view-${view}`, { state: "visible" });
        await page.evaluate(() => document.querySelectorAll("article details").forEach((d) => { d.open = true; }));
        await check(view);
      }
    });
  }
}

for (const width of [1280, 390]) {
  test(`text at 200% stays readable at ${width}px`, async (t) => {
    const page = await open(t, { viewport: { width, height: 900 } });
    await load(page, "graftUnknown");
    await page.locator("#labs > summary").click();
    await page.locator("#evidence-details > summary").click();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const clipped = await page.evaluate(() => [...document.querySelectorAll("header *, main *")].filter((n) => !n.matches(".table") && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1
      && getComputedStyle(n).display !== "inline" && !n.closest(".visually-hidden, select")).map((n) => `${n.tagName}.${n.className}#${n.id}`));
    const past = await page.evaluate(() => [...document.querySelectorAll("header *, main *")].filter((n) => n.offsetParent && !n.closest(".table") && n.getBoundingClientRect().right > innerWidth + 1)
      .map((n) => `${n.tagName}#${n.id} ends at ${Math.round(n.getBoundingClientRect().right)}`));
    assert.deepEqual([clipped, past], [[], []]);
    for (const view of ["how-it-works", "evidence"]) {
      await page.evaluate((v) => { location.hash = v; }, view);
      await page.waitForSelector(`#view-${view}`, { state: "visible" });
      await page.evaluate(() => document.querySelectorAll("article details").forEach((d) => { d.open = true; }));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, view);
    }
    await page.evaluate(() => { location.hash = "calculator"; });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  });
}

test("every example loads and gives a result", async (t) => {
  const page = await open(t);
  for (const x of EXAMPLES) {
    await load(page, x.id);
    assert.match(await headline(page), /^Stage /, x.id);
  }
});

/* ---------- Numbers: missing, invalid and valid ---------- */

const BAD_SBP = ["abc", "120abc", "120/80", "-", ".", "1e", "NaN", "Infinity", "126 mmHg", "20", "900"];

/** Opens a scored case with a synthetic model, so that the SBP rules can be seen. No real model exists in this release. */
async function openScored(t, id, options) {
  const page = await open(t, options, withModel({ [id]: { ...reference.model, equationId: id } }));
  await load(page, "ordinary");
  await page.locator("[name=x_modality]").first().check();
  await page.locator("[name=x_name]").first().check();
  await page.check("[name=cutoff]");
  await pick(page, "p_group", "a");
  await enter(page, "#input-p_x1", "42");
  return page;
}
/** Types with real key presses and leaves the field. */
async function enter(page, selector, text) {
  await page.click(selector);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  if (text) await page.keyboard.type(text);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => document.querySelector("#result-body .headline").textContent !== "Updating…");
}
const outcome = (page) => page.evaluate(() => ({
  number: document.querySelectorAll("#result-body .probability, #print-summary .probability").length,
  fallback: /126 mmHg/.test(document.getElementById("print-summary").textContent) && /126 mmHg/.test(document.getElementById("result-body").textContent),
  error: !document.getElementById("error-p_sbp").hidden,
  stage: document.querySelector("#result-body .headline").textContent,
}));

test("SBP as typed: blank uses 126 and says so, unusable text blocks, and both change cleanly", async (t) => {
  const page = await openScored(t, "EQ02");
  const FALLBACK = { number: 2, fallback: true, error: false, stage: "Stage I" };
  const BLOCKED = { number: 0, fallback: false, error: true, stage: "Stage I" };
  const VALID = { number: 2, fallback: false, error: false, stage: "Stage I" };
  assert.deepEqual(await outcome(page), FALLBACK);
  for (const text of BAD_SBP) {
    await enter(page, "#input-p_sbp", text);
    assert.deepEqual(await outcome(page), BLOCKED, `missing or valid to ${text}`);
    assert.equal(await page.inputValue("#input-p_sbp"), text, "the entry stays visible");
    assert.equal(await page.getAttribute("#input-p_sbp", "aria-invalid"), "true");
    assert.match(await page.textContent("#print-summary"), /Systolic blood pressure\s*Entry cannot be used/);
    await enter(page, "#input-p_sbp", "118");
    assert.deepEqual(await outcome(page), VALID, `${text} to valid`);
  }
  for (const blank of ["", "   "]) {
    await enter(page, "#input-p_sbp", "abc");
    await enter(page, "#input-p_sbp", blank);
    assert.deepEqual(await outcome(page), FALLBACK, "invalid to missing");
  }
  await enter(page, "#input-p_sbp", "118.5");
  assert.deepEqual(await outcome(page), VALID);
});

test("pasted SBP text is judged like typed text", async (t) => {
  const page = await openScored(t, "EQ02");
  const paste = async (text) => {
    await page.locator("#input-p_sbp").evaluate((n, x) => { n.focus(); n.select(); document.execCommand("insertText", false, x); }, text);
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#result-body .headline").textContent !== "Updating…");
  };
  await paste("120/80 mmHg");
  assert.equal((await outcome(page)).number, 0);
  await paste(" 120 ");
  assert.deepEqual(await outcome(page), { number: 2, fallback: false, error: false, stage: "Stage I" });
});

test("a click that leaves a prediction number still counts", async (t) => {
  const page = await open(t, {}, withModel({ EQ01: { ...reference.model, equationId: "EQ01" }, EQ02: reference.model }));
  await load(page, "ordinary");
  await page.locator("[name=x_modality]").first().check();
  await page.locator("[name=x_name]").first().check();
  await pick(page, "x_tier", "Tier 2");
  await page.check("[name=cutoff]");
  const slowClick = async (target) => {
    await target.evaluate((n) => n.scrollIntoView({ block: "center", behavior: "instant" }));
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  await page.click("#input-p_sbp");
  await page.keyboard.type("900");
  await page.waitForTimeout(500);
  await slowClick(page.locator("[name=p_group][value=a]"));
  assert.equal(await page.locator("[name=p_group]:checked").getAttribute("value"), "a");
  await page.waitForSelector("#error-p_sbp:not([hidden])");
  await enter(page, "#input-p_x1", "42");
  await enter(page, "#input-p_sbp", "");
  await page.click("#input-p_x1");
  await page.keyboard.type("1");
  await page.waitForTimeout(500);
  await slowClick(page.getByRole("button", { name: "Switch to the Tier 1 equation" }));
  await page.waitForFunction(() => document.querySelector("[name=x_tier]:checked").value === "Tier 1");
});

test("an out-of-scope case with an unusable number prints in words", async (t) => {
  const page = await open(t);
  await load(page, "ordinary");
  await enter(page, "#input-bmiDirect", "36,2");
  await pick(page, "adult", "no");
  assert.equal(await headline(page), "Outside scope");
  const text = await page.textContent("#print-summary");
  assert.match(text, /Baseline BMI\s*Entry cannot be used/);
  assert.match(text, /This report gives no stage/);
  assert.doesNotMatch(text, /object/);
});

test("a blank SBP has no fallback outside EQ02, EQ04 and EQ06", async (t) => {
  const page = await openScored(t, "EQ01");
  assert.equal((await outcome(page)).number, 0);
  assert.match(await page.textContent("#result-body"), /Systolic blood pressure is required/);
  assert.doesNotMatch(await page.textContent("#section-prediction"), /126/);
});

test("an unusable stage input blocks the stage, and correcting it brings the stage back", async (t) => {
  const page = await open(t);
  await load(page, "ordinary");
  for (const text of ["abc", "36.2abc", "36/2", "-", ".", "1e", "36,2", "5", "999"]) {
    await enter(page, "#input-bmiDirect", text);
    assert.equal(await headline(page), "1 answer left", text);
    assert.equal(await page.locator("#error-bmiDirect").isVisible(), true, text);
    assert.equal(await page.locator("#print").isDisabled(), true, text);
    assert.doesNotMatch(await page.textContent("#print-summary"), /Stage/, text);
  }
  await enter(page, "#input-bmiDirect", "37");
  assert.equal(await headline(page), "Stage I");
  assert.equal(await page.locator("#error-bmiDirect").isVisible(), false);
  await enter(page, "#input-bmiDirect", "");
  assert.equal(await headline(page), "1 answer left", "blank is missing");
  assert.equal(await page.locator("#error-bmiDirect").isVisible(), false);
});

test("a cleared follow-up answer is explained, and does not come back", async (t) => {
  const page = await open(t);
  await load(page, "pastDialysis");
  await pick(page, "dialysis", "unknown");
  await pick(page, "dialysis", "maintenance");
  assert.equal(await headline(page), "1 answer left");
  assert.match(await page.textContent("#result-body"), /follow-up answers were cleared/);
  await pick(page, "dialysisRecency", "beyond");
  assert.equal(await page.inputValue("#input-dialysisDays"), "");
  /* Only the optional day count was cleared here, so there is a result, and the note stands beside it. */
  await load(page, "dialysis");
  await page.click("#confirm-clear");
  assert.doesNotMatch(await page.textContent("#result-body"), /were cleared/);
  await pick(page, "dialysisRecency", "unknown");
  await pick(page, "dialysisRecency", "within");
  assert.equal(await headline(page), "Stage IV");
  assert.match(await page.textContent("#result-body"), /follow-up answers were cleared/);
  await enter(page, "#input-dialysisDays", "3");
  assert.doesNotMatch(await page.textContent("#result-body"), /were cleared/);
});

test("past maintenance dialysis reads the same on screen and in print", async (t) => {
  const page = await open(t);
  await load(page, "pastDialysis");
  assert.equal(await headline(page), "Stage III or IV");
  const words = "Stage III or IV — current dialysis status is unresolved. Maintenance dialysis was documented, but recent ongoing treatment or sustained recovery has not been established.";
  for (const part of ["#result-body", "#print-summary"]) assert.equal((await page.textContent(part)).split(words).length, 2, part);
});

test("no release path gives a probability while no model is approved", async (t) => {
  const page = await open(t, {}, (p) => p.addInitScript(() => {
    window.copied = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (x) => { window.copied.push(x); } } });
  }));
  for (const x of EXAMPLES) {
    await load(page, x.id);
    await page.click("#copy");
    await page.getByText("Summary copied.").waitFor();
    const text = await page.evaluate(() => [document.getElementById("result-body").textContent, document.getElementById("print-summary").textContent, window.copied.at(-1)].join("\n"));
    assert.doesNotMatch(text, /%|Research probability|126 mmHg/, x.id);
    assert.equal(text.split("Stage-only report. No outcome probability is included.").length, 3, "print and copy say so");
  }
});

/* ---------- Layout ---------- */

for (const [width, height] of [[1366, 768], [1280, 720]]) {
  test(`the usual result fits a ${width}x${height} laptop without scrolling inside it`, async (t) => {
    const page = await open(t, { viewport: { width, height } });
    for (const x of EXAMPLES) {
      await load(page, x.id);
      const panel = page.locator("#results");
      await page.waitForFunction(() => document.getElementById("results").classList.contains("fits"), null, { timeout: 2000 });
      assert.ok(await panel.evaluate((n) => n.scrollHeight <= n.clientHeight + 1 && getComputedStyle(n).overflowY === "visible"), x.id);
    }
  });
}

for (const [width, height, most] of [[320, 700, 0.5], [375, 667, 0.4], [390, 844, 0.3], [844, 390, 0.45], [667, 375, 0.5], [768, 1024, 0.2]]) {
  test(`the header and result strip leave room at ${width}x${height}`, async (t) => {
    const page = await open(t, { viewport: { width, height } });
    const used = await page.evaluate(() => document.querySelector(".site-header").offsetHeight + document.getElementById("strip").offsetHeight);
    assert.ok(used <= height * most, `${used} of ${height}`);
    const small = await page.evaluate(() => [...document.querySelectorAll("button, nav a, summary, select, input:not([type=radio],[type=checkbox])")].filter((n) => n.offsetParent)
      .map((n) => [n.textContent.trim().slice(0, 20), n.getBoundingClientRect()]).filter(([, r]) => r.width < 24 || r.height < 24).map(([x]) => x));
    assert.deepEqual(small, [], "every control is at least 24 px");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  });
}

/** Number of text-drawing commands on each page of a Chromium PDF. */
function textPerPage(pdf) {
  const raw = pdf.toString("latin1");
  return [...raw.matchAll(/\/Type\s*\/Page\b[^]*?\/Contents\s+(\d+) 0 R/g)].map(([, id]) => {
    const at = raw.search(new RegExp(`(^|\\n)${id} 0 obj`));
    const start = raw.indexOf("stream", at) + 6 + (raw[raw.indexOf("stream", at) + 6] === "\r" ? 2 : 1);
    return (inflateSync(pdf.subarray(start, raw.indexOf("endstream", start))).toString("latin1").match(/\bT[jJ]\b/g) ?? []).length;
  });
}

for (const [format, name] of [["A4", "a4"], ["Letter", "letter"]]) {
  test(`the ${format} printout has no blank page and keeps its words whole`, chromiumOnly, async (t) => {
    const page = await open(t, { colorScheme: "dark" });
    for (const id of ["ordinary", "pastDialysis", "graftUnknown"]) {
      await load(page, id);
      const pdf = await page.pdf({ path: `${SHOTS}summary-${id}-${name}.pdf`, format });
      const text = textPerPage(pdf);
      assert.ok(text.length >= 1 && text.length <= 2, `${id}: ${text.length} pages`);
      assert.ok(text.every((n) => n > 3), `${id}: text per page ${text}`);
    }
    const scored = await openScored(t, "EQ02");
    assert.equal((await outcome(scored)).number, 2);
    assert.match(await scored.textContent("#print-summary"), /Stage and research probability\./);
    const text = textPerPage(await scored.pdf({ format }));
    assert.ok(text.length <= 3 && text.every((n) => n > 3), `with a synthetic probability, text per page ${text}`);
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: format === "A4" ? 680 : 703, height: 960 });
    const broken = await page.evaluate(() => [...document.querySelectorAll("#print-summary *")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map((n) => n.textContent.slice(0, 40)));
    assert.deepEqual(broken, []);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#print-summary tr")].filter((n) => getComputedStyle(n).breakInside !== "avoid").length), 0);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll("body *")].filter((n) => n.offsetParent && ["sticky", "fixed"].includes(getComputedStyle(n).position)).length), 0);
  });
}
