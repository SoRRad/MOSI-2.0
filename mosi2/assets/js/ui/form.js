import { byId, el } from "./dom.js";
import { infoButton } from "./info.js";

const topicOf = (label) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label).replace(/\?$/, "");

/** Builds one question. onChange(id, value, isTyping) */
export function renderField(q, onChange) {
  const describedBy = [q.note && `note-${q.id}`, q.list && `list-${q.id}`, `error-${q.id}`].filter(Boolean).join(" ");
  const isGroup = q.type === "choice";
  const label = isGroup
    ? el("span", { class: "label", id: `label-${q.id}` }, q.label)
    : el("label", { class: "label", id: `label-${q.id}`, for: `input-${q.id}` }, q.label);
  const optional = q.optional && !q.blank && el("span", { class: "optional" }, "optional");

  let control;
  if (isGroup) {
    const options = q.blank ? [{ value: "", label: q.blank }, ...q.options] : q.options;
    control = el("div", { class: "options", role: "radiogroup", "aria-labelledby": `label-${q.id}`, "aria-describedby": describedBy },
      options.map((o) => el("label", { class: "option" },
        el("input", { type: "radio", name: q.id, value: o.value, autocomplete: "off", onchange: () => onChange(q.id, o.value, false) }),
        el("span", {}, o.label))));
  } else if (q.type === "select") {
    control = el("select", { id: `input-${q.id}`, name: q.id, autocomplete: "off", "aria-describedby": describedBy, onchange: (e) => onChange(q.id, e.target.value, false) },
      el("option", { value: "" }, "Choose an answer"), q.options.map((o) => el("option", { value: o.value }, o.label)));
  } else {
    control = el("div", { class: "number" },
      el("input", { id: `input-${q.id}`, name: q.id, type: "text", inputmode: q.integer ? "numeric" : "decimal", autocomplete: "off",
        "aria-describedby": `unit-${q.id} ${describedBy}`,
        oninput: (e) => onChange(q.id, e.target.value, true), onchange: (e) => onChange(q.id, e.target.value, false) }),
      el("span", { class: "unit", id: `unit-${q.id}` }, q.unit));
  }

  return el("div", { class: `field${q.row ? " row" : ""}`, id: `field-${q.id}` },
    el("div", { class: "label-row" }, label, optional, q.help && infoButton(q.id, topicOf(q.label), q.help)),
    q.note && el("p", { class: "help", id: `note-${q.id}` }, q.note),
    q.list && el("ul", { class: "condition-list", id: `list-${q.id}` }, q.list.map((x) => el("li", {}, x))),
    control,
    el("p", { class: "field-error", id: `error-${q.id}`, hidden: true }));
}

export const controls = (id) => [...document.querySelectorAll(`[name="${id}"]`)];

export function setValue(id, value) {
  for (const c of controls(id)) {
    if (c.type === "radio") c.checked = c.value === (value ?? "");
    else c.value = value ?? "";
  }
}

export function setError(id, message) {
  const slot = byId(`error-${id}`);
  if (!slot || slot.textContent === (message ?? "")) return;
  slot.textContent = message ?? "";
  slot.hidden = !message;
  byId(`field-${id}`).classList.toggle("has-error", Boolean(message));
  for (const c of controls(id)) {
    if (message) c.setAttribute("aria-invalid", "true"); else c.removeAttribute("aria-invalid");
  }
}

export function focusField(id) {
  const field = byId(`field-${id}`);
  const parent = field?.closest("details");
  if (parent) parent.open = true;
  const all = controls(id);
  field?.scrollIntoView({ block: "center" });
  (all.find((c) => c.checked) ?? all[0])?.focus({ preventScroll: true });
}
