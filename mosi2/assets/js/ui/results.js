import { el } from "./dom.js";
import { STAGES } from "../domain/staging.js";
import {
  VERSION_LINE, components, drivers, enteredValues, formatProbability, ruleText, stageHeadline, unresolved,
} from "../reporting/describe.js";

const list = (items) => el("ul", {}, items.map((t) => el("li", {}, t)));

function stageScale(stages) {
  return el("div", { class: "scale", "aria-hidden": "true" }, STAGES.map((s) =>
    el("span", { class: stages.includes(s) ? `on s-${s}` : "" }, s)));
}

function stageBlock(s) {
  if (!s.stages) return [el("p", { class: "headline" }, stageHeadline(s)), el("p", {}, s.text)];
  return [
    el("p", { class: "headline" }, stageHeadline(s)),
    el("p", { class: "sub" }, s.status === "exact" ? "Severity stage" : "Possible stages; the evidence does not settle one"),
    stageScale(s.stages),
    el("dl", { class: "components" }, components(s).map((c) =>
      el("div", {}, el("dt", {}, c.name), el("dd", {}, el("strong", {}, c.code), el("span", {}, c.detail))))),
    el("h3", {}, "Why this stage?"),
    el("p", {}, ruleText(s)),
    list(drivers(s)),
  ];
}

function probabilityBlock(equation, score, heading) {
  if (!equation) return [];
  const facts = [["Equation", `${equation.id}${equation.tier ? `, ${equation.tier}` : ""}`], ["Outcome", equation.endpoint.label],
    ["Group", equation.modality === "surgery" ? "Surgery" : "Medication"]];
  return [
    el(heading, {}, "Research probability"),
    score.status === "ok"
      ? [el("p", { class: "probability" }, formatProbability(score.probability)),
        el("p", {}, `Estimated probability of ${equation.endpoint.sentence}.`),
        score.substitutions.map((x) => el("p", { class: "note" }, `${x.label} was not observed. The accepted fallback of ${x.value} ${x.unit} was used.`))]
      : el("div", { class: "note" }, el("p", {}, score.status === "unavailable" ? "Not available" : "Not calculated"), list(score.reasons.map((r) => r.text))),
    el("dl", { class: "facts" }, facts.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))),
    el("p", { class: "help" }, "The stage above does not depend on this selection. Surgery and medication probabilities come from different groups and cannot be compared as treatment effects."),
  ];
}

export function renderResults({ staging, equation, score }) {
  return [
    ...stageBlock(staging),
    ...probabilityBlock(equation, score, "h3"),
    el("details", {}, el("summary", {}, "Rules and version"),
      el("p", {}, VERSION_LINE),
      el("p", {}, "The reviewer supplies the Si tier for evidence whose detailed criteria are not yet in this tool.")),
  ].flat(Infinity);
}

/** Printed research summary, built only from the calculated case. */
export function renderSummary({ input, staging, equation, score, example, predictors }) {
  const gaps = unresolved(staging);
  const rows = [...enteredValues(input), ...predictors];
  return [
    el("h1", {}, "MOSI 2.0 research summary"),
    el("p", {}, "For research and methodological evaluation only. Not for clinical decision-making, treatment selection, or patient-care use. This is not a clinical note."),
    example && el("p", {}, el("strong", {}, example)),
    el("h2", {}, "Result"),
    stageBlock(staging),
    probabilityBlock(equation, score, "h2"),
    el("h2", {}, "Unresolved evidence"),
    gaps.note && el("p", {}, gaps.note),
    gaps.items.length > 0 && list(gaps.items),
    el("h2", {}, "Inputs"),
    el("table", {}, el("tbody", {}, rows.map((r) => el("tr", {}, el("th", { scope: "row" }, r.label), el("td", {}, r.value))))),
    el("h2", {}, "Version"),
    el("p", {}, `${VERSION_LINE} Model: ${score?.scientificVersion ?? "none"}.`),
  ].flat(Infinity).filter(Boolean);
}
