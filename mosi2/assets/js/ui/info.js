/**
 * Information button with a small non-modal dialog. Click, tap or Enter opens it and moves focus in;
 * hovering opens it without moving focus. Escape, Close, or leaving it dismisses it.
 */
import { el } from "./dom.js";

let current = null;

/** byPointer: a press elsewhere closed the panel, so the page must not scroll back to the button. */
function close(returnFocus = false, byPointer = false) {
  if (!current) return;
  const { button, panel } = current;
  current = null;
  clearTimeout(button.timer);
  const inside = panel.contains(document.activeElement);
  panel.hidden = true;
  panel.querySelector("details").open = false;
  button.setAttribute("aria-expanded", "false");
  if (returnFocus || inside) button.focus({ preventScroll: byPointer });
}

function open(button, panel, pinned) {
  if (current?.button !== button) close();
  clearTimeout(button.timer);
  current = { button, panel, pinned };
  panel.hidden = false;
  button.setAttribute("aria-expanded", "true");
  if (pinned) panel.focus({ preventScroll: true });
}

export function infoButton(id, topic, [short, detail]) {
  const panel = el("div", { class: "info-panel", id: `help-${id}`, role: "dialog", "aria-label": `About ${topic}`, tabindex: "-1", hidden: true },
    el("p", {}, short),
    el("details", {}, el("summary", {}, "Definition and evidence"), el("p", {}, detail)),
    el("button", { type: "button", class: "quiet", onclick: () => close(true) }, "Close"));
  const button = el("button", { type: "button", class: "info", "aria-label": `About ${topic}`, "aria-expanded": "false", "aria-controls": `help-${id}` },
    el("span", { "aria-hidden": "true" }, "i"));
  button.addEventListener("click", () => {
    if (current?.button === button && current.pinned) close(true);
    else open(button, panel, true);
  });
  for (const part of [button, panel]) {
    part.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(button.timer);
      if (current?.button !== button) button.timer = setTimeout(() => open(button, panel, false), 250);
    });
    part.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(button.timer);
      button.timer = setTimeout(() => { if (current?.button === button && !current.pinned) close(); }, 300);
    });
  }
  panel.addEventListener("pointerdown", () => { if (current) current.pinned = true; });
  return [button, panel];
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && current) { e.preventDefault(); close(current.pinned); }
});
document.addEventListener("pointerdown", (e) => {
  if (current && !current.panel.contains(e.target) && !current.button.contains(e.target)) close(false, true);
});
document.addEventListener("focusin", (e) => {
  if (current?.pinned && !current.panel.contains(e.target) && e.target !== current.button) {
    const { button, panel } = current;
    current = null;
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
});
