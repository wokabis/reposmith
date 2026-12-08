import { h } from "./dom.js";
import { icon } from "./icons.js";

export interface ComboItem {
  value: string;
  label: string;
  meta?: string;
  group?: string;
}

export interface ComboboxOptions {
  items?: ComboItem[];
  emptyText?: string;
  placeholder?: string;
  onSelect?: (item: ComboItem) => void;
  onInput?: (value: string) => void;
  groupBy?: boolean;
}

function score(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  const t = text.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.includes(q)) return 70;
  // word-boundary start
  if (t.split(/[\s/_.-]+/).some((w) => w.startsWith(q))) return 60;
  let i = 0;
  for (const ch of q) {
    const at = t.indexOf(ch, i);
    if (at === -1) return 0;
    i = at + 1;
  }
  return 20;
}

/**
 * ARIA 1.2 combobox (input + listbox, aria-activedescendant).
 * Wraps the given input in a `.rs-combobox` container.
 */
export class Combobox {
  readonly input: HTMLInputElement;
  readonly root: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private items: ComboItem[] = [];
  private filtered: ComboItem[] = [];
  private activeIndex = -1;
  private readonly listId: string;
  private readonly opts: ComboboxOptions;
  private open_ = false;

  constructor(input: HTMLInputElement, options: ComboboxOptions = {}) {
    this.input = input;
    this.opts = options;
    this.listId = `rs-list-${Math.random().toString(36).slice(2, 9)}`;
    input.classList.add("rs-combobox__input");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-haspopup", "listbox");
    input.setAttribute("aria-controls", this.listId);
    input.setAttribute("autocomplete", "off");
    if (options.placeholder) input.setAttribute("placeholder", options.placeholder);

    this.list = h("div", {
      class: "rs-listbox rs-hidden",
      attrs: { id: this.listId, role: "listbox" },
    });

    const chevron = h("span", { class: "rs-combobox__chevron", attrs: { "aria-hidden": "true" } }, icon("chevronDown", 14));
    this.root = h("div", { class: "rs-combobox" });
    // Self-mount: insert the wrapper where the input currently lives, then
    // move the input inside it (order matters — append() detaches first).
    const parent = input.parentNode;
    if (parent) parent.insertBefore(this.root, input);
    this.root.append(input, chevron, this.list);

    input.addEventListener("focus", () => this.render(true));
    input.addEventListener("input", () => {
      this.render(true);
      this.opts.onInput?.(input.value);
    });
    input.addEventListener("keydown", (e) => this.onKeyDown(e));
    document.addEventListener("mousedown", (e) => {
      if (this.open_ && !this.root.contains(e.target as Node)) this.close();
    });
    this.items = options.items ?? [];
  }

  /** Wrap and return the container (call instead of appending the raw input). */
  mount(): HTMLDivElement { return this.root; }

  setItems(items: ComboItem[]): void {
    this.items = items;
    if (this.open_) this.render(true);
  }

  setValue(value: string): void { this.input.value = value; }

  get value(): string { return this.input.value; }

  open(): void { this.render(true); }
  close(): void {
    this.open_ = false;
    this.list.classList.add("rs-hidden");
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
    this.activeIndex = -1;
  }

  private render(openList: boolean): void {
    const query = this.input.value;
    const scored = this.items
      .map((item) => ({ item, s: score(query, `${item.label} ${item.meta ?? ""}`) }))
      .filter((e) => e.s > 0)
      .sort((a, b) => b.s - a.s || a.item.label.localeCompare(b.item.label));
    this.filtered = scored.slice(0, 200).map((e) => e.item);
    this.activeIndex = this.filtered.length ? 0 : -1;

    this.list.replaceChildren();
    if (!this.filtered.length) {
      this.list.append(h("div", { class: "rs-listbox__empty", text: this.opts.emptyText ?? "No matches" }));
    } else {
      let lastGroup: string | undefined;
      this.filtered.forEach((item, index) => {
        if (this.opts.groupBy && item.group && item.group !== lastGroup) {
          lastGroup = item.group;
          this.list.append(h("div", { class: "rs-listbox__group", text: item.group }));
        }
        const id = `${this.listId}-opt-${index}`;
        const option = h("div", {
          class: "rs-option",
          attrs: { id, role: "option", "aria-selected": String(index === this.activeIndex) },
        },
          h("span", { class: "rs-option__label", text: item.label }),
          item.meta ? h("span", { class: "rs-option__meta", text: item.meta }) : null,
        );
        option.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          this.choose(item);
        });
        option.addEventListener("mouseenter", () => this.setActive(index, false));
        this.list.append(option);
      });
    }
    if (openList) {
      this.open_ = true;
      this.list.classList.remove("rs-hidden");
      this.input.setAttribute("aria-expanded", "true");
      this.syncActiveDescendant();
    }
  }

  private syncActiveDescendant(): void {
    if (this.activeIndex >= 0) this.input.setAttribute("aria-activedescendant", `${this.listId}-opt-${this.activeIndex}`);
    else this.input.removeAttribute("aria-activedescendant");
    this.list.querySelectorAll(".rs-option").forEach((node, i) => {
      node.setAttribute("aria-selected", String(i === this.activeIndex));
    });
  }

  private setActive(index: number, scroll = true): void {
    if (!this.filtered.length) return;
    this.activeIndex = ((index % this.filtered.length) + this.filtered.length) % this.filtered.length;
    this.syncActiveDescendant();
    if (scroll) {
      this.list.querySelectorAll(".rs-option")[this.activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }

  private choose(item: ComboItem): void {
    this.input.value = item.label;
    this.close();
    this.opts.onSelect?.(item);
    this.input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** Choose the exact item matching the current input value, if any. */
  chooseExact(): boolean {
    const exact = this.items.find((i) => i.value === this.input.value || i.label === this.input.value);
    if (exact) { this.choose(exact); return true; }
    return false;
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!this.open_) { this.render(true); return; }
      this.setActive(this.activeIndex + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Home" && this.open_) {
      event.preventDefault(); this.setActive(0);
    } else if (event.key === "End" && this.open_) {
      event.preventDefault(); this.setActive(this.filtered.length - 1);
    } else if (event.key === "Enter") {
      if (this.open_ && this.activeIndex >= 0 && this.filtered[this.activeIndex]) {
        event.preventDefault();
        this.choose(this.filtered[this.activeIndex] as ComboItem);
      } else if (this.chooseExact()) {
        event.preventDefault();
      }
    } else if (event.key === "Escape" && this.open_) {
      event.preventDefault();
      this.close();
    } else if (event.key === "Tab") {
      this.close();
    }
  }
}

/** Convenience: create a combobox-wrapped input + label field. */
export function createComboboxInput(options: ComboboxOptions & { ariaLabel?: string }): { input: HTMLInputElement; combobox: Combobox } {
  const input = h("input", {
    class: "rs-input",
    attrs: { type: "text", ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}) },
  });
  const combobox = new Combobox(input, options);
  return { input, combobox };
}
