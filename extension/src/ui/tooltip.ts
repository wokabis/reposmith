import { h } from "./dom.js";

let current: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (timer) { clearTimeout(timer); timer = null; }
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
}

function hide(): void {
  current?.remove();
  current = null;
}

function show(anchor: HTMLElement, text: string): void {
  hide();
  const tip = h("div", { class: "rs-tooltip", attrs: { role: "tooltip" }, text });
  document.body.append(tip);
  current = tip;
  const rect = anchor.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));
  let top = rect.top - tipRect.height - 8;
  if (top < 8) top = rect.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

/**
 * Attach a design-system tooltip. Elements keep their native `title` out of
 * the way (it is moved into the tooltip) so there is never a double tip.
 */
export function attachTooltip(element: HTMLElement, text?: string): () => void {
  const label = text ?? element.getAttribute("title") ?? "";
  if (!label) return () => undefined;
  element.removeAttribute("title");
  const tooltipId = `rs-tip-${Math.random().toString(36).slice(2, 9)}`;
  element.setAttribute("aria-describedby", tooltipId);

  const onEnter = (): void => {
    clearTimers();
    timer = setTimeout(() => {
      show(element, label);
      if (current) current.id = tooltipId;
    }, 450);
  };
  const onLeave = (): void => {
    clearTimers();
    hideTimer = setTimeout(hide, 120);
  };
  const onFocus = (): void => { clearTimers(); show(element, label); if (current) current.id = tooltipId; };
  const onBlur = (): void => { clearTimers(); hide(); };

  element.addEventListener("mouseenter", onEnter);
  element.addEventListener("mouseleave", onLeave);
  element.addEventListener("focus", onFocus);
  element.addEventListener("blur", onBlur);
  return () => {
    element.removeEventListener("mouseenter", onEnter);
    element.removeEventListener("mouseleave", onLeave);
    element.removeEventListener("focus", onFocus);
    element.removeEventListener("blur", onBlur);
  };
}
