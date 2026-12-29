import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test, { after, before } from "node:test";
import { chromium } from "playwright";
import { EXAMPLES } from "../../../mosi2/assets/js/app/examples.js";
import { BASE, createPreview } from "../../../scripts/mosi2/serve.mjs";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const reference = JSON.parse(readFileSync(new URL("../fixtures/reference.json", import.meta.url)));
const SHOTS = new URL("../../../test-output/", import.meta.url).pathname;
const WIDTHS = [320, 375, 390, 768, 820, 1280, 1440];
let server; let browser; let url;

before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createPreview();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}${BASE}`;
  browser = await chromium.launch();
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
  const page = await open(t, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  for (const topic of ["hypertension", "diabetes or prediabetes"]) {
    const b = page.locator(`button[aria-label="About ${topic}"]`);
    const box = await b.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
    await b.tap();
    assert.equal(await page.locator(".info-panel:visible").count(), 1);
  }
  await page.tap("#title-metabolic");
  assert.equal(await page.locator(".info-panel:visible").count(), 0);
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
    const hidden = await page.evaluate(() => {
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
  assert.equal(await page.locator("#result-body .probability").count(), 0, "an unreadable value never becomes the fallback");
  assert.match(await page.textContent("#result-body"), /Systolic blood pressure: Enter a plain number/);
  await page.fill("#input-p_sbp", "");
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

test("copy gives the same summary, only on request", async (t) => {
  const page = await open(t, { permissions: ["clipboard-read", "clipboard-write"] });
  await load(page, "ckd");
  await page.click("#copy");
  await page.getByText("Summary copied.").waitFor();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of ["Fictional example", "Stage III", "No urine albumin result is needed", "36.2 kg/m²", "App 0.2.0"]) assert.ok(text.includes(part), part);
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
  assert.equal(await page.locator("main").isVisible(), false);
  const text = await page.innerText("#print-summary");
  for (const part of ["Stage I or IV", "38.4 kg/m²", "Fictional example", "What would settle it", "Not for clinical decision-making", "AMENDED_ALT_A"]) assert.ok(text.includes(part), part);
  assert.equal(await page.locator("#print-summary button").count(), 0);
  await page.pdf({ path: `${SHOTS}research-summary.pdf`, format: "Letter" });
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
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const clipped = await page.evaluate(() => [...document.querySelectorAll("header *, main *")].filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1
      && getComputedStyle(n).display !== "inline" && !n.closest(".visually-hidden, select")).map((n) => `${n.tagName}.${n.className}#${n.id}`));
    assert.deepEqual(clipped, []);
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
