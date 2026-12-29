import { el } from "./dom.js";
import { focusField } from "./form.js";
import { STAGES } from "../domain/staging.js";
import { NOTICE } from "../reporting/report.js";

const list = (items) => el("ul", {}, items.map((t) => el("li", {}, t)));
const section = (tag, title, ...children) => [el(tag, {}, title), ...children];
const fieldLink = ({ id, label, note }) => el("li", {},
  el("button", { type: "button", class: "link", onclick: () => focusField(id) }, label), note && `: ${note}`);

function stageScale(stages) {
  return el("div", { class: "scale", "aria-hidden": "true" }, STAGES.map((s) =>
    el("span", { class: stages.includes(s) ? `on s-${s}` : "" }, s)));
}

const chipList = (chips) => el("dl", { class: "chips" }, chips.map((c) =>
  el("div", {}, el("dt", {}, c.name), el("dd", {}, el("strong", {}, c.code), el("span", {}, c.detail)))));

/** Compact row for the panel. The full wording is in the expandable section and in print. */
const chipRow = (chips) => el("ul", { class: "chip-row", "aria-label": "Stage components" }, chips.map((c) =>
  el("li", {}, el("strong", {}, c.code), el("span", {}, c.short))));

const evidenceTable = (rows) => el("table", { class: "evidence" },
  el("thead", {}, el("tr", {}, ["Evidence", "Finding", "Adds"].map((h) => el("th", { scope: "col" }, h)))),
  el("tbody", {}, rows.map((r) => el("tr", {},
    el("th", { scope: "row" }, r.label, el("span", { class: "cell-note" }, r.criterion)), el("td", {}, r.finding), el("td", {}, r.tier)))));

function predictionBlock(p, tag, onSwitchTier) {
  return [
    el(tag, {}, "Research probability"),
    p.probability
      ? [el("p", { class: "probability" }, p.probability), el("p", {}, p.sentence), p.substitutions.map((t) => el("p", { class: "note" }, t))]
      : el("div", { class: "note" }, el("p", {}, el("strong", {}, p.problem)), list(p.reasons),
        onSwitchTier && el("button", { type: "button", onclick: onSwitchTier }, "Switch to the Tier 1 equation"),
        onSwitchTier && el("p", { class: "help" }, "Tier 1 is a separate equation with its own list of inputs. Its result can differ.")),
    el("dl", { class: "facts" }, p.facts.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))),
    el("p", { class: "help" }, p.caution),
  ];
}

/** Shown until every required answer is in. */
export function renderPending(items, note) {
  if (!items.length) return [el("p", { class: "headline muted" }, "Updating…")];
  return [
    el("p", { class: "headline muted" }, items.length === 1 ? "1 answer left" : `${items.length} answers left`),
    note && el("p", { class: "note" }, note),
    el("p", {}, "The stage appears here once these are answered."),
    el("ul", {}, items.map(fieldLink)),
  ].filter(Boolean);
}

export function renderResults(r, { evidenceOpen, onSwitchTier, note }) {
  return [
    el("p", { class: "headline" }, r.headline),
    r.basis && el("p", { class: "sub" }, r.basis),
    r.message && el("p", {}, r.message),
    note && el("p", { class: "note" }, note),
    r.stages.length > 0 && stageScale(r.stages),
    r.chips.length > 0 && chipRow(r.chips),
    r.rule && section("h3", "Why this stage?", el("p", {}, r.rule), r.reasons.length > 0 && list(r.reasons)),
    r.settle.length > 0 && section("h3", "What would settle it", el("ul", {}, r.settle.map(fieldLink))),
    r.cannotNarrow && el("p", {}, r.cannotNarrow),
    r.noted.length > 0 && section("h3", "Recorded, but does not raise the stage", list(r.noted)),
    r.missingTests && el("p", { class: "help" }, r.missingTests),
    r.prediction && predictionBlock(r.prediction, "h3", onSwitchTier),
    r.evidence.length > 0 && el("details", { id: "evidence-details", open: evidenceOpen },
      el("summary", {}, "Full evidence and limits"), chipList(r.chips),
      r.notMeasured && el("p", {}, r.notMeasured),
      r.otherGaps.length > 0 && section("h3", r.gapsTitle, list(r.otherGaps)),
      el("div", { class: "table", role: "region", "aria-label": "Full evidence", tabindex: "0" }, evidenceTable(r.evidence)), el("p", { class: "help" }, r.version)),
  ].flat(Infinity).filter(Boolean);
}

const table = (rows) => el("table", {}, el("tbody", {}, rows.map((x) => el("tr", {}, el("th", { scope: "row" }, x.label), el("td", {}, x.value)))));

/** Printed research summary. */
export function renderSummary(r) {
  return [
    el("h1", {}, "MOSI 2.0 research summary"),
    el("p", {}, `${NOTICE} This is not a clinical note.`),
    el("p", {}, r.kind),
    r.example && el("p", {}, el("strong", {}, r.example)),
    el("p", { class: "headline" }, r.headline),
    r.basis && el("p", {}, r.basis),
    r.message && el("p", {}, r.message),
    r.chips.length > 0 && chipList(r.chips),
    r.rule && section("h2", "Why this stage?", el("p", {}, r.rule), r.reasons.length > 0 && list(r.reasons)),
    r.settle.length > 0 && section("h2", "What would settle it", list(r.settle.map((x) => x.label))),
    r.cannotNarrow && el("p", {}, r.cannotNarrow),
    r.noted.length > 0 && section("h2", "Recorded, but does not raise the stage", list(r.noted)),
    r.otherGaps.length > 0 && section("h2", r.gapsTitle, list(r.otherGaps)),
    r.notMeasured && el("p", {}, r.notMeasured),
    r.prediction && [predictionBlock(r.prediction, "h2"), table(r.prediction.inputs)],
    section("h2", "Entered answers", table(r.inputs)),
    r.evidence.length > 0 && section("h2", "Evidence", evidenceTable(r.evidence)),
    el("p", {}, r.version),
  ].flat(Infinity).filter(Boolean);
}
