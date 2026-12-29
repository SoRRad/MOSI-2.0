import { el, byId } from "./dom.js";

const describedBy = (q) => [q.help && `help-${q.id}`, `error-${q.id}`].filter(Boolean).join(" ");
const extras = (q) => q.help && el("p", { class: "help", id: `help-${q.id}` }, q.help);
const errorSlot = (q) => el("p", { class: "field-error", id: `error-${q.id}`, hidden: true });

export function renderField(q, onChange) {
  if (q.type === "choice") {
    return el("fieldset", { class: "field", id: `field-${q.id}`, "aria-describedby": describedBy(q) },
      el("legend", {}, q.label), extras(q),
      el("div", { class: q.stacked ? "choices stacked" : "choices" }, q.options.map((o) =>
        el("label", { class: "choice" },
          el("input", { type: "radio", name: q.id, value: o.value, autocomplete: "off", onchange: () => onChange(q.id, o.value) }),
          el("span", {}, o.label)))),
      errorSlot(q));
  }
  return el("div", { class: "field", id: `field-${q.id}` },
    el("label", { for: `input-${q.id}` }, q.label), extras(q),
    el("div", { class: "number" },
      el("input", { id: `input-${q.id}`, name: q.id, type: "text", inputmode: q.integer ? "numeric" : "decimal", autocomplete: "off",
        "aria-describedby": `${describedBy(q)} unit-${q.id}`, oninput: (e) => onChange(q.id, e.target.value) }),
      el("span", { class: "unit", id: `unit-${q.id}` }, q.unit)),
    errorSlot(q));
}

export const controls = (id) => [...document.querySelectorAll(`[name="${id}"]`)];

export function setValue(id, value) {
  for (const c of controls(id)) {
    if (c.type === "radio") c.checked = c.value === value;
    else c.value = value ?? "";
  }
}

export function setError(id, message) {
  const slot = byId(`error-${id}`);
  if (!slot) return;
  slot.textContent = message ?? "";
  slot.hidden = !message;
  byId(`field-${id}`).classList.toggle("has-error", Boolean(message));
  for (const c of controls(id)) {
    if (message) c.setAttribute("aria-invalid", "true");
    else c.removeAttribute("aria-invalid");
  }
}

export function focusField(id) {
  const all = controls(id);
  const target = all.find((c) => c.checked) ?? all[0];
  byId(`field-${id}`)?.scrollIntoView({ block: "center" });
  target?.focus({ preventScroll: true });
}
