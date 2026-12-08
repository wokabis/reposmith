import { h, type Child } from "./dom.js";
import { createButton } from "./button.js";
import { createInput } from "./field.js";
import { icon } from "./icons.js";

export interface DialogAction {
  label: string;
  variant?: "primary" | "default" | "ghost" | "danger";
  icon?: Parameters<typeof icon>[0];
  alignStart?: boolean;
  onClick?: () => void | Promise<void>;
}

export interface DialogHandle {
  close(result?: unknown): void;
  readonly element: HTMLDialogElement;
}

export interface DialogOptions {
  title: string;
  description?: string;
  body: Child[];
  actions?: DialogAction[];
  width?: number;
  initialFocus?: HTMLElement | null;
  onClose?: (result?: unknown) => void;
}

/** Open a modal dialog (native <dialog>, top layer, built-in focus trap). */
export function openDialog(options: DialogOptions): DialogHandle {
  const dialog = h("dialog", { class: "rs-dialog" });
  if (options.width) dialog.style.setProperty("--rs-dialog-width", `${options.width}px`);

  let result: unknown;
  const close = (value?: unknown): void => {
    result = value;
    if (dialog.open) dialog.close();
  };

  const closeBtn = createButton({
    icon: "x", variant: "ghost", size: "sm", iconOnly: true, ariaLabel: "Close dialog",
    onClick: () => close(),
  });

  const header = h("div", { class: "rs-dialog__header" },
    h("div", { class: "rs-dialog__heading" },
      h("h2", { class: "rs-dialog__title", text: options.title }),
      options.description ? h("p", { class: "rs-dialog__description", text: options.description }) : null,
    ),
    closeBtn,
  );

  const body = h("div", { class: "rs-dialog__body" }, ...options.body);

  const footer = h("div", { class: "rs-dialog__footer" });
  const startActions = (options.actions ?? []).filter((a) => a.alignStart);
  const endActions = (options.actions ?? []).filter((a) => !a.alignStart);
  for (const action of startActions) {
    const b = createButton({
      label: action.label, variant: action.variant, icon: action.icon,
      onClick: async () => { await action.onClick?.(); },
    });
    b.dataset.align = "start";
    footer.append(b);
  }
  for (const action of endActions) {
    footer.append(createButton({
      label: action.label, variant: action.variant, icon: action.icon,
      onClick: async () => { await action.onClick?.(); },
    }));
  }

  dialog.append(header, body);
  if (footer.children.length) dialog.append(footer);
  document.body.append(dialog);

  dialog.addEventListener("close", () => {
    dialog.remove();
    options.onClose?.(result);
  });
  // Click on backdrop closes (click target === dialog itself outside content)
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });

  dialog.showModal();
  const focusTarget = options.initialFocus ?? body.querySelector<HTMLElement>("input, textarea, select, button:not([aria-label='Close dialog'])") ?? closeBtn;
  focusTarget.focus();
  if (focusTarget instanceof HTMLInputElement) focusTarget.select();

  return { close, element: dialog };
}

export function confirmDialog(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: boolean): void => { if (!settled) { settled = true; resolve(value); } };
    const handle = openDialog({
      title: options.title,
      body: [h("p", { text: options.message, style: { color: "var(--rs-text-2)", lineHeight: "var(--rs-leading-snug)" } })],
      actions: [
        { label: options.cancelLabel ?? "Cancel", onClick: () => { done(false); handle.close(false); } },
        {
          label: options.confirmLabel ?? "Confirm",
          variant: options.danger ? "danger" : "primary",
          icon: options.danger ? "trash" : "check",
          onClick: () => { done(true); handle.close(true); },
        },
      ],
      onClose: () => done(false),
    });
  });
}

export function promptDialog(options: {
  title: string;
  label?: string;
  value?: string;
  placeholder?: string;
  confirmLabel?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: string | null): void => { if (!settled) { settled = true; resolve(value); } };
    const input = createInput({ placeholder: options.placeholder, value: options.value });
    const body: Child[] = [];
    if (options.label) body.push(h("p", { class: "rs-label", text: options.label }));
    body.push(input);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { done(input.value.trim()); handle.close(input.value.trim()); }
    });
    const handle = openDialog({
      title: options.title,
      body,
      initialFocus: input,
      actions: [
        { label: "Cancel", onClick: () => { done(null); handle.close(null); } },
        {
          label: options.confirmLabel ?? "OK", variant: "primary",
          onClick: () => { const v = input.value.trim(); done(v || null); handle.close(v || null); },
        },
      ],
      onClose: () => done(null),
    });
  });
}
