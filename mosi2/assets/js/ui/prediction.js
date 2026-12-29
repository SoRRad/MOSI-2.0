/** Optional prediction section. Built only from equations with a usable model file. */
import { EQUATIONS } from "../domain/registry.js";
import { byId, el } from "./dom.js";
import { renderField, setError, setValue } from "./form.js";

const TREATMENT = { surgery: "Surgery", medication: "Medication" };
const CUTOFF = {
  surgery: "The evidence above was all recorded before the procedure",
  medication: "The evidence above was all recorded before the medication was started",
};
const unique = (items) => [...new Set(items)];

export function createPrediction(modelFor, isEnabled, onChange) {
  const enabled = EQUATIONS.filter(isEnabled);
  const state = { modality: "", name: "", months: "", tier: "", cutoff: false, raw: {} };
  const touched = new Set();
  let shownModel = null;
  const section = byId("section-prediction");
  const matches = () => enabled.filter((e) => e.modality === state.modality && (!state.name || e.endpoint.name === state.name)
    && (!state.months || String(e.endpoint.months) === state.months) && (!state.tier || (e.tier ?? "none") === state.tier));

  const equation = () => {
    const found = matches();
    return state.name && state.months && state.tier && found.length === 1 ? found[0] : null;
  };

  function choiceField(key, label, values, name, help) {
    return renderField({ id: `x_${key}`, type: "choice", label, help, options: values.map((v) => ({ value: v, label: name(v) })) },
      (_, value) => { set(key, value); });
  }

  /** Later choices depend on earlier ones, so changing one clears those after it. */
  function set(key, value) {
    const order = ["modality", "name", "months", "tier"];
    state[key] = value;
    order.slice(order.indexOf(key) + 1).forEach((k) => { state[k] = ""; });
    if (key === "modality") { state.cutoff = false; state.raw = {}; }
    for (const [k, pick] of [["months", (e) => String(e.endpoint.months)], ["tier", (e) => e.tier ?? "none"]]) {
      if (state.name && !state[k] && (k === "months" || state.months)) {
        const options = unique(matches().map(pick));
        if (options.length === 1) [state[k]] = options;
      }
    }
    render(`x_${key}`);
    onChange();
  }

  function render(focusId) {
    const fields = [choiceField("modality", "Treatment", unique(enabled.map((e) => e.modality)), (v) => TREATMENT[v])];
    const of = (pick, clear) => unique(enabled.filter((e) => e.modality === state.modality && clear(e)).map(pick));
    if (state.modality) {
      fields.push(el("label", { class: "option", id: "field-cutoff" },
        el("input", { type: "checkbox", name: "cutoff", checked: state.cutoff, autocomplete: "off", onchange: (e) => { state.cutoff = e.target.checked; onChange(); } }),
        el("span", {}, CUTOFF[state.modality])));
      fields.push(choiceField("name", "Outcome", of((e) => e.endpoint.name, () => true), (v) => v));
    }
    if (state.name) fields.push(choiceField("months", "Time point", of((e) => String(e.endpoint.months), (e) => e.endpoint.name === state.name), (v) => `${v} months`));
    if (state.months) {
      const tiers = of((e) => e.tier ?? "none", (e) => e.endpoint.name === state.name && String(e.endpoint.months) === state.months);
      if (tiers.some((t) => t !== "none")) {
        fields.push(choiceField("tier", "Input tier", tiers, (v) => v,
          ["The tiers are separate equations for the same outcome, each with its own list of inputs.", "Their results can differ. The tool never swaps one for the other. If the equation you chose is missing an input, it is not calculated. The tier has no effect on the stage."]));
      }
    }
    const e = equation();
    const model = e && modelFor(e);
    if (model) {
      /* Carry an entry over from another equation only when it means the same thing there. */
      const same = (p) => { const old = shownModel?.predictors.find((x) => x.name === p.name); return old && old.type === p.type && old.unit === p.unit && old.label === p.label; };
      const usable = (p, v) => p.type !== "categorical" || p.levels.some((l) => l.value === v);
      if (shownModel !== model) {
        state.raw = Object.fromEntries(model.predictors.filter((p) => same(p) && usable(p, state.raw[p.name])).map((p) => [p.name, state.raw[p.name]]));
      }
      shownModel = model;
      fields.push(el("h3", {}, "Inputs for this equation"));
      for (const p of model.predictors) {
        if (p.derivedFrom) { fields.push(el("p", { class: "help" }, `${p.label} is taken from your answers above.`)); continue; }
        const note = p.name === "sbp" && e.sbpFallback !== null ? `If left blank, ${e.sbpFallback} ${p.unit} is used and reported.` : undefined;
        fields.push(renderField({ ...p, note, id: `p_${p.name}`, type: p.type === "categorical" ? "choice" : "number", options: p.levels },
          (_, value, isTyping) => {
            state.raw[p.name] = value;
            if (!isTyping) touched.add(p.name);
            onChange(isTyping ? "typing" : p.type === "categorical" ? undefined : "left");
          }));
      }
    }
    byId("prediction-fields").replaceChildren(...fields);
    for (const k of ["modality", "name", "months", "tier"]) if (state[k]) setValue(`x_${k}`, state[k]);
    for (const [k, v] of Object.entries(state.raw)) setValue(`p_${k}`, v);
    if (focusId) (document.querySelector(`[name="${focusId}"]:checked`) ?? document.body).focus();
  }

  return {
    state, equation,
    show(visible) { section.hidden = !visible || enabled.length === 0; },
    tierOne() {
      const e = equation();
      return e?.tier === "Tier 2" ? enabled.find((x) => x.tier === "Tier 1" && x.modality === e.modality && x.endpoint.name === e.endpoint.name && x.endpoint.months === e.endpoint.months) : undefined;
    },
    switchTier() { state.tier = "Tier 1"; render("x_tier"); onChange(); },
    showErrors(errors) {
      for (const p of modelFor(equation())?.predictors ?? []) setError(`p_${p.name}`, (touched.has(p.name) && errors.find((x) => x.field === p.name)?.message) || null);
    },
    reset() { touched.clear(); Object.assign(state, { modality: "", name: "", months: "", tier: "", cutoff: false, raw: {} }); render(); },
    start() { if (enabled.length) render(); },
  };
}
