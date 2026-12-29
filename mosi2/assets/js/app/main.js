import { APPROVED_MODELS } from "../../../models/approved-models.js";
import { EQUATIONS, equationName, equationsFor, getEquation } from "../domain/registry.js";
import { scoreEquation, validateModel } from "../domain/scoring.js";
import { stageCase } from "../domain/staging.js";
import { buildCase, buildPredictors } from "../domain/validation.js";
import { VERSION_LINE, predictorValues, stageHeadline } from "../reporting/describe.js";
import { byId, el } from "../ui/dom.js";
import { focusField, renderField, setError, setValue } from "../ui/form.js";
import { renderResults, renderSummary } from "../ui/results.js";
import { EXAMPLES } from "./examples.js";
import { QUESTIONS, SECTIONS, isVisible } from "./schema.js";

/* All case data lives in this object and is gone when the page closes. */
const state = { values: {}, task: "", equationId: "", example: "", result: null };

const modelFor = (e) => (e && Object.hasOwn(APPROVED_MODELS, e.id) ? APPROVED_MODELS[e.id] : undefined);
const isEnabled = (e) => validateModel(e, modelFor(e)).length === 0;
const chosenEquation = () => (state.task === "stage" ? null : getEquation(state.equationId));

const TASK = { id: "task", type: "choice", label: "What do you want to calculate?", stacked: true, options: [
  { value: "stage", label: "Stage only" },
  { value: "surgery", label: "Stage and surgical research probability" },
  { value: "medication", label: "Stage and medication research probability" },
] };

/* ---------- Results ---------- */

function showMessage(text) {
  byId("result-body").replaceChildren(el("p", { class: "headline muted" }, "No result yet"), el("p", {}, text));
  byId("print-summary").replaceChildren(el("p", {}, "No current result. Calculate a case before printing."));
  byId("print").disabled = true;
}

function invalidate() {
  const had = state.result !== null;
  state.result = null;
  if (had) {
    showMessage("An input changed, so the last result was removed. Calculate again.");
    byId("status").textContent = "Result removed because an input changed.";
  }
}

function clearErrors() {
  document.querySelectorAll(".field.has-error").forEach((f) => setError(f.id.replace("field-", ""), null));
  byId("error-summary").hidden = true;
}

function showErrors(errors) {
  errors.forEach((e) => setError(e.field, e.message));
  const box = byId("error-summary");
  const label = (id) => byId(`field-${id}`).querySelector("legend, label").textContent;
  box.replaceChildren(
    el("h3", {}, errors.length === 1 ? "1 answer needs attention" : `${errors.length} answers need attention`),
    el("ul", {}, errors.map((e) => el("li", {}, el("button", { type: "button", class: "link", onclick: () => focusField(e.field) }, label(e.field)), `: ${e.message}`))));
  box.hidden = false;
  box.focus();
}

function calculate(event) {
  event.preventDefault();
  clearErrors();
  const errors = [];
  if (!state.task) errors.push({ field: "task", message: "Choose an answer." });
  const equation = chosenEquation();
  if (state.task && state.task !== "stage" && !equation) errors.push({ field: "equation", message: "Choose an equation." });
  const built = buildCase(state.values);
  const model = equation && isEnabled(equation) ? modelFor(equation) : undefined;
  const predictors = buildPredictors(model, state.values);
  errors.push(...built.errors, ...predictors.errors);
  if (errors.length) { invalidate(); showErrors(errors); return; }

  const staging = stageCase(built.input);
  const score = equation ? scoreEquation(equation, modelFor(equation), predictors.values, staging) : null;
  state.result = { input: built.input, staging, equation, score, example: state.example,
    predictors: predictorValues(model, predictors.values, score) };
  byId("result-body").replaceChildren(...renderResults(state.result));
  byId("print-summary").replaceChildren(...renderSummary(state.result));
  byId("print").disabled = false;
  byId("status").textContent = `Result: ${stageHeadline(staging)}.`;
  updateSticky();
  byId("results").focus({ preventScroll: true });
  const { top } = byId("results").getBoundingClientRect();
  if (top < 0 || top > window.innerHeight * 0.6) byId("results").scrollIntoView({ block: "start" });
}

/* ---------- Form ---------- */

function syncVisibility() {
  /* Clearing a hidden question can hide others, so repeat until nothing changes. */
  for (let changed = true; changed;) {
    changed = false;
    for (const q of QUESTIONS) {
      const visible = isVisible(q, state.values);
      byId(`field-${q.id}`).hidden = !visible;
      if (!visible && state.values[q.id]) {
        delete state.values[q.id];
        setValue(q.id, "");
        setError(q.id, null);
        changed = true;
      }
    }
  }
}

function markEdited() {
  if (!state.example) return;
  if (!state.example.startsWith("Edited")) state.example = `Edited from a fictional example: ${state.example.split(": ")[1]}`;
  renderBadge();
}

function onAnswer(id, value) {
  state.values[id] = value;
  markEdited();
  setError(id, null);
  if (id === "uacr") setError("siReviewer", null);
  byId("error-summary").hidden = true;
  syncVisibility();
  invalidate();
}

function renderBadge() {
  byId("example-badge").textContent = state.example;
  byId("example-badge").hidden = !state.example;
}

function renderPredictors() {
  const equation = chosenEquation();
  const box = byId("predictor-fields");
  Object.keys(state.values).filter((k) => k.startsWith("p_")).forEach((k) => delete state.values[k]);
  byId("section-equation").hidden = !state.task || state.task === "stage";
  if (!equation) { box.replaceChildren(); return; }
  if (!isEnabled(equation)) {
    box.replaceChildren(el("div", { class: "note" },
      el("p", {}, `${equation.id} is not available in this release. Its approved model file has not been supplied, so there is nothing to enter here. The stage can still be calculated.`)));
    return;
  }
  const { predictors } = modelFor(equation);
  box.replaceChildren(
    el("h3", {}, "Required for this equation"),
    el("ul", { class: "checklist" }, predictors.map((p) => el("li", {}, p.label,
      p.name === "sbp" && equation.sbpFallback !== null && ` (${equation.sbpFallback} ${p.unit} is used if blank)`))),
    ...predictors.map((p) => renderField(p.type === "categorical"
      ? { id: `p_${p.name}`, type: "choice", label: p.label, options: p.levels }
      : { ...p, id: `p_${p.name}`, type: "number" }, onAnswer)));
}

function onTask(id, value) {
  state.task = value;
  state.equationId = "";
  setError(id, null);
  setError("equation", null);
  const select = byId("equation");
  select.replaceChildren(el("option", { value: "" }, "Choose an equation"),
    ...(value === "stage" ? [] : equationsFor(value).map((e) => el("option", { value: e.id }, `${equationName(e)}${isEnabled(e) ? "" : " – not available"}`))));
  renderPredictors();
  invalidate();
}

function resetAll() {
  Object.assign(state, { values: {}, task: "", equationId: "", example: "" });
  clearErrors();
  setValue("task", "");
  QUESTIONS.forEach((q) => setValue(q.id, ""));
  byId("example").value = "";
  renderBadge();
  renderPredictors();
  syncVisibility();
  state.result = null;
  showMessage("Answer the questions, then calculate.");
  byId("status").textContent = "All inputs cleared.";
}

function loadExample() {
  const example = EXAMPLES.find((x) => x.id === byId("example").value);
  if (!example) return;
  const { task } = state;
  resetAll();
  byId("example").value = example.id;
  setValue("task", task || "stage");
  onTask("task", task || "stage");
  state.values = { ...example.values };
  Object.entries(state.values).forEach(([k, v]) => setValue(k, v));
  state.example = `Fictional example: ${example.label}`;
  syncVisibility();
  renderBadge();
  byId("status").textContent = "Fictional example loaded.";
}

function buildForm() {
  byId("section-task").append(renderField(TASK, onTask));
  for (const s of SECTIONS) {
    byId(`section-${s.id}`).append(
      ...(s.help ? [el("p", { class: "help" }, s.help)] : []),
      ...QUESTIONS.filter((q) => q.section === s.id).map((q) => renderField(q, onAnswer)));
  }
  byId("equation").addEventListener("change", (e) => {
    state.equationId = e.target.value;
    setError("equation", null);
    renderPredictors();
    invalidate();
  });
  byId("example").append(...EXAMPLES.map((x) => el("option", { value: x.id }, x.label)));
  byId("load-example").addEventListener("click", loadExample);
  byId("reset").addEventListener("click", () => { resetAll(); byId("calc-title").focus(); });
  byId("form").addEventListener("submit", calculate);
  byId("print").addEventListener("click", () => window.print());
}

/* ---------- Page ---------- */

const VIEWS = { calculator: "Calculator", methods: "Methods", evidence: "Evidence and limitations", about: "About" };

function route(moveFocus) {
  const name = Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : "calculator";
  for (const v of Object.keys(VIEWS)) {
    byId(`view-${v}`).hidden = v !== name;
    const link = document.querySelector(`nav a[href="#${v}"]`);
    if (v === name) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  document.title = name === "calculator" ? "MOSI 2.0 Research Tool" : `${VIEWS[name]} | MOSI 2.0 Research Tool`;
  if (moveFocus) { window.scrollTo(0, 0); byId(`view-${name}`).querySelector("h1, h2").focus({ preventScroll: true }); }
}

function setupTheme() {
  const button = byId("theme");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? "dark" : "light")) === "dark";
  const label = () => { button.textContent = isDark() ? "Light theme" : "Dark theme"; };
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
  document.querySelectorAll("[data-enabled-count]").forEach((n) => { n.textContent = `${count} of ${EQUATIONS.length}`; });
}

/* Stick the results only when all of them fit on screen. */
function updateSticky() {
  const panel = byId("results");
  panel.classList.toggle("fits", panel.offsetHeight + 32 <= window.innerHeight);
}

buildForm();
syncVisibility();
renderPredictors();
showMessage("Answer the questions, then calculate.");
renderAvailability();
document.querySelectorAll("[data-version]").forEach((n) => { n.textContent = VERSION_LINE; });
document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => {
  byId(b.dataset.jump).scrollIntoView({ block: "start" });
  byId(b.dataset.jump).focus({ preventScroll: true });
}));
/* Handled here so that the address keeps naming the current view. */
document.querySelector(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  document.querySelector("#main > :not([hidden]) h1").focus();
});
setupTheme();
new ResizeObserver(updateSticky).observe(byId("results"));
window.addEventListener("resize", updateSticky);
window.addEventListener("hashchange", () => route(true));
route(false);
document.documentElement.classList.add("ready");
