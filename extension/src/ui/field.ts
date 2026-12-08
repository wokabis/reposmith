import { h, type Child } from "./dom.js";
import { icon } from "./icons.js";

export interface FieldOptions {
  label: string;
  htmlFor?: string;
  optional?: boolean;
  hint?: string;
}

export function createField(options: FieldOptions, ...controls: Child[]): HTMLDivElement {
  const labelText: Child[] = [options.label];
  if (options.optional) labelText.push(h("span", { class: "rs-label__optional", text: "(optional)" }));
  const wrap = h("div", { class: "rs-field" });
  const label = h("label", {
    class: "rs-label",
    ...(options.htmlFor ? { attrs: { for: options.htmlFor } } : {}),
  }, ...labelText);
  wrap.append(label, ...(controls.filter((c) => c !== null && c !== undefined && c !== false) as Array<string | Node>));
  if (options.hint) wrap.append(h("p", { class: "rs-hint", text: options.hint }));
  return wrap;
}

export function createInput(options: {
  id?: string; type?: string; placeholder?: string; value?: string; mono?: boolean;
  autocomplete?: string; spellcheck?: boolean; ariaLabel?: string;
} = {}): HTMLInputElement {
  const input = h("input", {
    class: options.mono ? "rs-input rs-input--mono" : "rs-input",
    attrs: {
      type: options.type ?? "text",
      ...(options.id ? { id: options.id } : {}),
      ...(options.placeholder ? { placeholder: options.placeholder } : {}),
      ...(options.autocomplete ? { autocomplete: options.autocomplete } : {}),
      ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
      ...(options.spellcheck === false ? { spellcheck: "false" } : {}),
    },
  });
  if (options.value !== undefined) input.value = options.value;
  return input;
}

export function createTextarea(options: {
  id?: string; placeholder?: string; value?: string; rows?: number; mono?: boolean; ariaLabel?: string;
} = {}): HTMLTextAreaElement {
  const area = h("textarea", {
    class: options.mono ? "rs-textarea rs-textarea--mono" : "rs-textarea",
    attrs: {
      ...(options.id ? { id: options.id } : {}),
      ...(options.placeholder ? { placeholder: options.placeholder } : {}),
      ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
      rows: String(options.rows ?? 3),
    },
  });
  if (options.value !== undefined) area.value = options.value;
  return area;
}

export interface SelectOption { value: string; label: string; disabled?: boolean }

/** Native select styled by the design system (best keyboard support). */
export function createSelect(options: { id?: string; ariaLabel?: string; options?: SelectOption[]; value?: string }): HTMLSelectElement {
  const select = h("select", {
    class: "rs-select__control",
    attrs: {
      ...(options.id ? { id: options.id } : {}),
      ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
    },
  });
  for (const opt of options.options ?? []) {
    const el = h("option", { attrs: { value: opt.value, ...(opt.disabled ? { disabled: true } : {}) }, text: opt.label });
    select.append(el);
  }
  if (options.value !== undefined) select.value = options.value;
  const wrap = h("span", { class: "rs-select" }, select);
  // Return the select; wrapper is its parent (select.rs-select__control needs .rs-select parent for chevron)
  (select as HTMLSelectElement & { wrapper?: HTMLElement }).wrapper = wrap;
  return select;
}

export function createCheckbox(options: { label: string; checked?: boolean; id?: string; onChange?: (checked: boolean) => void }): HTMLLabelElement {
  const input = h("input", {
    attrs: { type: "checkbox", ...(options.id ? { id: options.id } : {}), ...(options.checked ? { checked: true } : {}) },
  });
  if (options.onChange) input.addEventListener("change", () => options.onChange?.(input.checked));
  return h("label", { class: "rs-check" }, input, h("span", { text: options.label }));
}

export interface SwitchControl {
  element: HTMLButtonElement;
  readonly checked: boolean;
  setChecked(value: boolean, fire?: boolean): void;
  onChange(handler: (checked: boolean) => void): void;
}

export function createSwitch(options: { label?: string; checked?: boolean; ariaLabel?: string; onChange?: (checked: boolean) => void }): SwitchControl {
  const track = h("span", { class: "rs-switch__track", attrs: { "aria-hidden": "true" } }, h("span", { class: "rs-switch__thumb" }));
  const btn = h("button", {
    class: "rs-switch",
    attrs: {
      type: "button", role: "switch",
      "aria-checked": String(Boolean(options.checked)),
      ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
    },
  }, track);
  if (options.label) btn.append(h("span", { text: options.label }));
  let handler = options.onChange;
  const control: SwitchControl = {
    element: btn,
    get checked() { return btn.getAttribute("aria-checked") === "true"; },
    setChecked(value: boolean, fire = false) {
      btn.setAttribute("aria-checked", String(value));
      if (fire) handler?.(value);
    },
    onChange(h2) { handler = h2; },
  };
  btn.addEventListener("click", () => {
    const next = !control.checked;
    control.setChecked(next);
    handler?.(next);
  });
  return control;
}

export interface SegmentedOption<T extends string = string> { value: T; label: string; icon?: Parameters<typeof icon>[0] }

export interface SegmentedControl<T extends string = string> {
  element: HTMLDivElement;
  readonly value: T;
  setValue(value: T, fire?: boolean): void;
  onChange(handler: (value: T) => void): void;
}

/** Single-select segmented control with roving tabindex (radio group pattern). */
export function createSegmented<T extends string>(options: { options: SegmentedOption<T>[]; value: T; ariaLabel?: string; onChange?: (value: T) => void }): SegmentedControl<T> {
  const root = h("div", {
    class: "rs-segmented",
    attrs: { role: "radiogroup", ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}) },
  });
  let handler = options.onChange;
  let current = options.value;
  const buttons = new Map<T, HTMLButtonElement>();

  const control: SegmentedControl<T> = {
    element: root,
    get value() { return current; },
    setValue(value: T, fire = false) {
      current = value;
      for (const [v, btn] of buttons) {
        btn.setAttribute("aria-checked", String(v === value));
        btn.tabIndex = v === value ? 0 : -1;
      }
      if (fire) handler?.(value);
    },
    onChange(h2) { handler = h2; },
  };

  for (const opt of options.options) {
    const btn = h("button", {
      class: "rs-segmented__item",
      attrs: { type: "button", role: "radio", "aria-checked": String(opt.value === current) },
      text: opt.label,
    });
    if (opt.icon) btn.prepend(icon(opt.icon, 13));
    btn.tabIndex = opt.value === current ? 0 : -1;
    btn.addEventListener("click", () => { control.setValue(opt.value); handler?.(opt.value); });
    btn.addEventListener("keydown", (event) => {
      const keys = options.options.map((o) => o.value);
      const idx = keys.indexOf(opt.value);
      let nextIdx: number | null = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIdx = (idx + 1) % keys.length;
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIdx = (idx - 1 + keys.length) % keys.length;
      else if (event.key === "Home") nextIdx = 0;
      else if (event.key === "End") nextIdx = keys.length - 1;
      if (nextIdx !== null) {
        event.preventDefault();
        const v = keys[nextIdx] as T;
        control.setValue(v);
        handler?.(v);
        buttons.get(v)?.focus();
      }
    });
    buttons.set(opt.value, btn);
    root.append(btn);
  }
  return control;
}
