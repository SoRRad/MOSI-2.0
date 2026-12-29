import { APPROVED_MODELS } from "../../../models/approved-models.js";
import { EQUATIONS } from "../domain/registry.js";
import { scoreEquation, validateModel } from "../domain/scoring.js";
import { scopeProblem, stageCase } from "../domain/staging.js";
import { buildCase, buildPredictors } from "../domain/validation.js";
import { VERSION_LINE, buildReport, reportText } from "../reporting/report.js";
import { byId, el } from "../ui/dom.js";
import { renderField, setError, setValue } from "../ui/form.js";
import { createPrediction } from "../ui/prediction.js";
import { renderPending, renderResults, renderSummary } from "../ui/results.js";
import { EXAMPLES } from "./examples.js";
import { GROUPS, QUESTIONS, isVisible, question } from "./schema.js";

/* All case data lives in this object and is gone when the page closes. */
const state = { raw: {}, touched: new Set(), example: null, edited: false, cleared: new Set(), report: null };

const modelFor = (e) => (e && Object.hasOwn(APPROVED_MODELS, e.id) ? APPROVED_MODELS[e.id] : undefined);
const isEnabled = (e) => validateModel(e, modelFor(e)).length === 0;
const prediction = createPrediction(modelFor, isEnabled, (how) => {
  markEdited();
  if (how === "typing") waitForPause();
  else if (how === "left") afterLeaving();
  else update();
});

const SECTION_NAMES = { baseline: "Baseline", metabolic: "Metabolic conditions", organ: "Organ evidence" };
const exampleText = () => (state.example ? `${state.edited ? "Edited from a fictional example" : "Fictional example"}: ${state.example.label}` : "");
const announce = (text) => { if (byId("status").textContent !== text) byId("status").textContent = text; };

/* ---------- Result ---------- */

/** Shown while a question whose answer was cleared is back on the page and still blank. */
const clearedNote = () => (QUESTIONS.some((q) => state.cleared.has(q.id) && isVisible(q, state.raw))
  ? "Some follow-up answers were cleared when their question was hidden. Enter them again if they apply." : "");

function showPending(items, note) {
  state.report = null;
  byId("result-body").replaceChildren(...renderPending(items, note));
  byId("print-summary").replaceChildren(el("p", {}, "There is no result to print yet. Answer the remaining questions first."));
  byId("print").disabled = true;
  byId("copy").disabled = true;
  byId("strip-text").textContent = items.length ? (items.length === 1 ? "1 answer left" : `${items.length} answers left`) : "Updating…";
}

function showResult(input) {
  const evidenceOpen = byId("evidence-details")?.open ?? false;
  /* Remove the old result first, so that nothing can leave it on screen. */
  showPending([]);
  const staging = stageCase(input);
  prediction.show(Boolean(staging.stages));
  let scored = null;
  let onSwitchTier = null;
  const equation = staging.stages ? prediction.equation() : null;
  if (equation) {
    const model = modelFor(equation);
    const { values, errors } = buildPredictors(model, prediction.state.raw);
    prediction.showErrors(errors);
    const score = scoreEquation({ equation, model, values, staging, input, cutoffConfirmed: prediction.state.cutoff });
    scored = { equation, model, values, score };
    if (score.reasons?.some((r) => r.code === "PREDICTOR_MISSING") && prediction.tierOne()) onSwitchTier = () => prediction.switchTier();
  }
  state.report = buildReport({ input, staging, example: exampleText(), scored });
  byId("result-body").replaceChildren(...renderResults(state.report, { evidenceOpen, onSwitchTier, note: clearedNote() }));
  byId("print-summary").replaceChildren(...renderSummary(state.report));
  byId("print").disabled = false;
  byId("copy").disabled = false;
  byId("strip-text").textContent = state.report.headline;
  const p = state.report.prediction;
  announce(`Result: ${state.report.headline}.${p ? ` Research probability: ${p.probability ?? p.problem.toLowerCase()}.` : ""}`);
}

function showProgress(missing, invalid) {
  for (const id of Object.keys(SECTION_NAMES)) {
    const required = QUESTIONS.filter((q) => GROUPS[q.group].section === id && !q.optional && q.role !== "display" && isVisible(q, state.raw));
    const done = required.filter((q) => !missing.includes(q.id) && !invalid.has(q.id)).length;
    const node = byId(`progress-${id}`);
    node.textContent = done === required.length ? "Complete" : `${done} of ${required.length}`;
    node.classList.toggle("done", done === required.length);
  }
}

/** Recalculates everything from the current answers, so a result can never be out of date. */
function update() {
  const { input, errors, missing } = buildCase(state.raw);
  const byField = new Map(errors.map((e) => [e.field, e.message]));
  for (const q of QUESTIONS) {
    const message = byField.get(q.id);
    setError(q.id, message && (q.type !== "number" || state.touched.has(q.id)) ? message : null);
  }
  showProgress(missing, byField);
  if (scopeProblem(input)) { showResult(input); return; }
  const items = [...missing.map((id) => ({ id })), ...errors.map((e) => ({ id: e.field, note: e.message }))]
    .sort((a, b) => QUESTIONS.findIndex((q) => q.id === a.id) - QUESTIONS.findIndex((q) => q.id === b.id))
    .map((x) => ({ ...x, label: question(x.id).short ?? question(x.id).label.replace(/\?$/, "") }));
  if (!items.length) { showResult(input); return; }
  prediction.show(false);
  if (byId("status").textContent.startsWith("Result:")) announce("The result was removed because an answer changed.");
  showPending(items, clearedNote());
}

/* ---------- Form ---------- */

function syncVisibility() {
  /* Clearing a hidden answer can hide others, so repeat until nothing changes. */
  for (let changed = true; changed;) {
    changed = false;
    for (const q of QUESTIONS) {
      const visible = isVisible(q, state.raw);
      byId(`field-${q.id}`).hidden = !visible;
      if (!visible && state.raw[q.id]) {
        delete state.raw[q.id];
        state.touched.delete(q.id);
        setValue(q.id, "");
        changed = true;
        state.cleared.add(q.id);
      }
    }
  }
  for (const [id, g] of Object.entries(GROUPS)) if (g.title) byId(`group-${id}`).hidden = state.raw.organReview !== "enter";
}

function markEdited() {
  if (!state.example || state.edited) return;
  state.edited = true;
  renderBadge();
}

let timer;
let pointerDown = false;
for (const type of ["pointerdown", "pointerup", "pointercancel"]) {
  document.addEventListener(type, () => { pointerDown = type === "pointerdown"; }, true);
}
/** Leaving a number field can show an error and move the page. Wait for the click that left it to finish. */
function updateAfterClick() {
  if (pointerDown) timer = setTimeout(updateAfterClick, 50);
  else update();
}

/** Drops the old result at once, then recalculates after a pause in typing. */
function waitForPause() {
  clearTimeout(timer);
  showPending([]);
  timer = setTimeout(updateAfterClick, 350);
}
function afterLeaving() {
  clearTimeout(timer);
  timer = setTimeout(updateAfterClick, 50);
}

function onAnswer(id, value, isTyping) {
  clearTimeout(timer);
  if (value) state.raw[id] = value; else delete state.raw[id];
  if (!isTyping) state.touched.add(id);
  state.cleared.delete(id);
  markEdited();
  if (isTyping) { waitForPause(); return; }
  syncVisibility();
  if (question(id).type === "number") afterLeaving();
  else update();
}

function renderBadge() {
  byId("example-badge").textContent = exampleText();
  byId("example-badge").hidden = !state.example;
}

function setAnswers(values, example) {
  clearTimeout(timer);
  Object.assign(state, { raw: { ...values }, touched: new Set(Object.keys(values)), cleared: new Set(), example, edited: false });
  for (const q of QUESTIONS) {
    if (q.initial && !state.raw[q.id]) state.raw[q.id] = q.initial;
    setValue(q.id, state.raw[q.id]);
  }
  byId("example").value = example?.id ?? "";
  byId("labs").open = QUESTIONS.some((q) => q.group === "labs" && state.raw[q.id]);
  prediction.reset();
  renderBadge();
  syncVisibility();
  update();
}

const hasOwnAnswers = () => (!state.example || state.edited)
  && (Object.keys(state.raw).some((id) => !question(id).initial) || prediction.state.modality !== "");

/** Runs the action, first asking for confirmation if it would discard typed answers. */
function confirmDiscard(action) {
  if (!hasOwnAnswers()) { action(); return; }
  byId("confirm-clear").onclick = () => { byId("confirm").close(); action(); };
  byId("confirm").showModal();
}

function buildForm() {
  for (const q of QUESTIONS) byId(`group-${q.group}`).append(renderField(q, onAnswer));
  byId("example").append(...EXAMPLES.map((x) => el("option", { value: x.id }, x.label)));
  byId("load-example").addEventListener("click", () => {
    const example = EXAMPLES.find((x) => x.id === byId("example").value);
    if (example) confirmDiscard(() => setAnswers(example.values, example));
    else byId("example").focus();
  });
  byId("reset").addEventListener("click", () => confirmDiscard(() => { setAnswers({}, null); announce("All answers cleared."); }));
  byId("confirm-keep").addEventListener("click", () => byId("confirm").close());
  byId("form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(timer); update(); });
  byId("print").addEventListener("click", () => window.print());
  byId("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(reportText(state.report));
      byId("copy-status").textContent = "Summary copied.";
    } catch {
      byId("copy-status").textContent = "The browser blocked copying. Use Print instead.";
    }
    setTimeout(() => { byId("copy-status").textContent = ""; }, 4000);
  });
}

/* ---------- Page ---------- */

const VIEWS = { calculator: "Calculator", "how-it-works": "How it works", evidence: "Evidence and about" };
const OLD_VIEWS = { methods: "how-it-works", about: "evidence" };

function route(moveFocus) {
  const hash = location.hash.slice(1);
  const wanted = OLD_VIEWS[hash] ?? hash;
  const name = Object.hasOwn(VIEWS, wanted) ? wanted : "calculator";
  for (const v of Object.keys(VIEWS)) {
    byId(`view-${v}`).hidden = v !== name;
    const link = document.querySelector(`nav a[href="#${v}"]`);
    if (v === name) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  document.title = name === "calculator" ? "MOSI 2.0 Research Tool" : `${VIEWS[name]} | MOSI 2.0 Research Tool`;
  if (moveFocus) { window.scrollTo(0, 0); byId(`view-${name}`).querySelector("h1").focus({ preventScroll: true }); }
}

function setupTheme() {
  const button = byId("theme");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? "dark" : "light")) === "dark";
  const label = () => {
    const name = isDark() ? "Light" : "Dark";
    button.replaceChildren(name, el("span", { class: "wide-only" }, " theme"));
    button.setAttribute("aria-label", `${name} theme`);
  };
  button.addEventListener("click", () => { document.documentElement.dataset.theme = isDark() ? "light" : "dark"; label(); });
  system.addEventListener("change", label);
  label();
}

function renderAvailability() {
  byId("availability").append(...EQUATIONS.map((e) => el("tr", {},
    el("th", { scope: "row" }, e.id),
    el("td", {}, e.endpoint.label, el("span", { class: "cell-note" },
      [e.modality === "surgery" ? "Surgery" : "Medication", e.tier].filter(Boolean).join(", "), e.note && `. ${e.note}`)),
    el("td", {}, isEnabled(e) ? "Available" : "Not available"))));
  const count = EQUATIONS.filter(isEnabled).length;
  byId("model-note").textContent = count === 0
    ? "Staging is available. Outcome probabilities are not enabled in this release."
    : `Staging is available. Outcome probabilities are available for ${count} of ${EQUATIONS.length} equations.`;
  byId("enabled-count").textContent = `${count} of ${EQUATIONS.length}`;
}

function setupResultPanel() {
  const panel = byId("results");
  /* Stick the panel only when all of it fits on screen. */
  const fit = () => panel.classList.toggle("fits", panel.offsetHeight + 32 <= window.innerHeight);
  new ResizeObserver(fit).observe(panel);
  window.addEventListener("resize", fit);
  /* The strip at the bottom repeats the result, so hide it while the result is in view. */
  new IntersectionObserver((entries) => byId("strip").classList.toggle("away", entries.at(-1).isIntersecting), { threshold: 0.1 }).observe(panel);
}

function jumpTo(id) {
  byId(id).scrollIntoView({ block: "start" });
  byId(id).focus({ preventScroll: true });
}

buildForm();
prediction.start();
setAnswers({}, null);
renderAvailability();
document.querySelectorAll("[data-version]").forEach((n) => { n.textContent = VERSION_LINE; });
document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => jumpTo(b.dataset.jump)));
/* Handled here so that the address keeps naming the current view. */
document.querySelector(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  document.querySelector("#main > :not([hidden]) h1").focus();
});
setupTheme();
setupResultPanel();
/* Keep keyboard focus clear of the strip at the bottom. Not every browser applies scroll-padding to focus. */
document.addEventListener("focusin", (e) => requestAnimationFrame(() => {
  const strip = byId("strip");
  if (!strip.offsetHeight || pointerDown || !e.target.matches(":focus-visible") || strip.contains(e.target) || strip.classList.contains("away")) return;
  const box = e.target.getBoundingClientRect();
  const over = box.bottom + 8 - strip.getBoundingClientRect().top;
  if (over > 0 && box.top > 0) window.scrollBy({ top: Math.min(over, box.top), behavior: "instant" });
}));
window.addEventListener("hashchange", () => route(true));
route(false);
document.documentElement.classList.add("ready");
