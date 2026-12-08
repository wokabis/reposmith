import { h } from "./dom.js";
import { icon, type IconName } from "./icons.js";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastOptions {
  title?: string;
  timeout?: number;
  actionLabel?: string;
  onAction?: () => void;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  success: "check",
  error: "alert",
  warning: "alert",
  info: "info",
};

function host(): HTMLElement {
  let el = document.querySelector<HTMLElement>(".rs-toasts");
  if (!el) {
    el = h("div", { class: "rs-toasts", attrs: { "aria-label": "Notifications" } });
    document.body.append(el);
  }
  return el;
}

/**
 * Show a toast. Signature stays backwards compatible with the legacy
 * `toast(message, type)` helper while supporting richer options.
 */
export function toast(message: string, tone: ToastTone = "info", options: ToastOptions = {}): void {
  const timeout = options.timeout ?? (tone === "error" ? 7000 : 4200);
  const node = h("div", {
    class: "rs-toast",
    attrs: { role: tone === "error" ? "alert" : "status", "aria-live": tone === "error" ? "assertive" : "polite" },
  });
  node.dataset.tone = tone;

  const iconWrap = h("span", { class: "rs-toast__icon" }, icon(TONE_ICON[tone], 15));
  const body = h("div", { style: { display: "grid", gap: "2px", flex: "1", minWidth: "0" } });
  if (options.title) {
    body.append(h("strong", { text: options.title }));
  }
  body.append(h("span", { class: "rs-toast__message", text: message }));

  if (options.actionLabel && options.onAction) {
    const action = h("button", {
      class: "rs-btn", attrs: { type: "button" }, dataset: { size: "sm", variant: "ghost" }, text: options.actionLabel,
      on: {
        click: () => { options.onAction?.(); dismiss(); },
      },
    });
    body.append(action);
  }

  const closeBtn = h("button", {
    class: "rs-toast__close",
    attrs: { type: "button", "aria-label": "Dismiss notification" },
    on: { click: () => dismiss() },
  }, icon("x", 12));

  node.append(iconWrap, body, closeBtn);
  host().append(node);

  let timer: ReturnType<typeof setTimeout> | null = setTimeout(dismiss, timeout);
  function dismiss(): void {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!node.isConnected) return;
    node.dataset.leaving = "true";
    setTimeout(() => node.remove(), 160);
  }
  node.addEventListener("mouseenter", () => { if (timer) { clearTimeout(timer); timer = null; } });
  node.addEventListener("mouseleave", () => { timer = setTimeout(dismiss, 1800); });
}

/** Legacy tone names used by older call sites ("ok" → success). */
export function normalizeTone(tone: string): ToastTone {
  if (tone === "ok" || tone === "success") return "success";
  if (tone === "error" || tone === "danger") return "error";
  if (tone === "warning" || tone === "warn") return "warning";
  return "info";
}

export function toastError(error: unknown, fallback = "Something went wrong."): void {
  const message = error instanceof Error ? error.message : String(error ?? fallback);
  toast(message || fallback, "error");
}
