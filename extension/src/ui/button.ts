import { h } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import { shortcutLabel } from "./dom.js";

export type ButtonVariant = "primary" | "default" | "ghost" | "subtle" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonOptions {
  label?: string;
  icon?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  ariaLabel?: string;
  title?: string;
  shortcut?: string;
  disabled?: boolean;
  loadingText?: string;
  onClick?: (event: MouseEvent) => void | Promise<void>;
}

function spinner(): HTMLSpanElement {
  const el = h("span", { class: "rs-spinner rs-btn__spinner", attrs: { hidden: true, "aria-hidden": "true" } });
  return el;
}

/** Create a design-system button. Text is always set via textContent. */
export function createButton(options: ButtonOptions = {}): HTMLButtonElement {
  const btn = h("button", {
    class: "rs-btn",
    attrs: {
      type: "button",
      ...(options.ariaLabel || options.iconOnly ? { "aria-label": options.ariaLabel ?? options.label ?? "" } : {}),
      ...(options.disabled ? { disabled: true } : {}),
      ...(options.title ? { title: options.title } : {}),
    },
  });
  if (options.variant && options.variant !== "default") btn.dataset.variant = options.variant;
  if (options.size && options.size !== "md") btn.dataset.size = options.size;
  if (options.iconOnly) btn.classList.add("rs-btn--icon");
  btn.append(spinner());
  if (options.icon) btn.append(icon(options.icon, options.size === "lg" ? 17 : 14));
  const labelSpan = h("span", { class: "rs-btn__label", text: options.label ?? "" });
  if (options.label || !options.iconOnly) btn.append(labelSpan);
  btn.dataset.icon = options.icon ?? "";
  if (options.shortcut) {
    btn.dataset.shortcut = options.shortcut;
    btn.title = options.title ?? shortcutLabel(options.shortcut);
  }
  if (options.loadingText) btn.dataset.loadingText = options.loadingText;
  if (options.onClick) {
    btn.addEventListener("click", (event) => { void options.onClick?.(event as MouseEvent); });
  }
  return btn;
}

/** Toggle the loading spinner; restores the original label afterwards. */
export function setLoading(btn: HTMLButtonElement, loading: boolean, label?: string): void {
  const spin = btn.querySelector<HTMLElement>(".rs-btn__spinner");
  const labelEl = btn.querySelector<HTMLElement>(".rs-btn__label");
  if (loading) {
    btn.dataset.loading = "true";
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    if (spin) spin.hidden = false;
    if (labelEl && label) {
      if (!btn.dataset.originalLabel) btn.dataset.originalLabel = labelEl.textContent ?? "";
      labelEl.textContent = label;
    }
  } else {
    delete btn.dataset.loading;
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    if (spin) spin.hidden = true;
    if (labelEl && btn.dataset.originalLabel) {
      labelEl.textContent = btn.dataset.originalLabel;
      delete btn.dataset.originalLabel;
    }
  }
}

export function setButtonDisabled(btn: HTMLButtonElement, disabled: boolean): void {
  btn.disabled = disabled;
}

/** Wrap an async handler so the button shows progress and cannot double-fire. */
export function busy<T>(btn: HTMLButtonElement, fn: () => Promise<T>, loadingLabel?: string): Promise<T> {
  setLoading(btn, true, loadingLabel ?? btn.dataset.loadingText);
  return fn().finally(() => setLoading(btn, false));
}
