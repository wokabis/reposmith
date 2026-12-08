/* Shared DOM helpers. */
export const qs = (selector, root = document) => root.querySelector(selector);
export const qsa = (selector, root = document) => [...root.querySelectorAll(selector)];

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function toast(message, type = "info", timeout = 4200) {
  const host = qs("#toasts") || (() => {
    const created = el("div", { id: "toasts" });
    document.body.append(created);
    return created;
  })();
  const node = el("div", { class: `toast ${type}`, text: message });
  host.append(node);
  setTimeout(() => node.remove(), timeout);
}

export function debounce(fn, wait = 150) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/** Searchable, funnel-style dropdown. */
export class Combo {
  /**
   * @param {{ input: HTMLInputElement, placeholder?: string, emptyText?: string, onSelect?: (item: any) => void, itemLabel?: (item: any) => string, itemMeta?: (item: any) => string }} options
   */
  constructor({ input, placeholder = "", emptyText = "No matches", onSelect, itemLabel = (item) => item.label, itemMeta = () => "" }) {
    this.input = input;
    this.items = [];
    this.filtered = [];
    this.active = -1;
    this.onSelect = onSelect;
    this.emptyText = emptyText;
    this.itemLabel = itemLabel;
    this.itemMeta = itemMeta;
    this.list = el("div", { class: "combo-list hidden", role: "listbox" });
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("placeholder", placeholder);
    input.parentElement?.classList.add("combo");
    input.parentElement?.append(this.list);
    input.addEventListener("input", () => this.render(input.value));
    input.addEventListener("focus", () => this.render(input.value));
    input.addEventListener("keydown", (event) => this.keydown(event));
    document.addEventListener("click", (event) => {
      if (!input.parentElement?.contains(/** @type {Node} */ (event.target))) this.close();
    });
  }

  setItems(items) {
    this.items = items || [];
    this.render(this.input.value);
  }

  filter(query) {
    const needle = String(query || "").toLowerCase();
    if (!needle) return this.items.slice(0, 200);
    return this.items
      .map((item) => {
        const label = this.itemLabel(item).toLowerCase();
        let score = 0;
        if (label === needle) score = 100;
        else if (label.startsWith(needle)) score = 80;
        else if (label.includes(needle)) score = 50;
        else if ([...needle].every((char) => label.includes(char))) score = 10;
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 200)
      .map((entry) => entry.item);
  }

  render(query) {
    this.filtered = this.filter(query);
    this.active = -1;
    this.list.innerHTML = "";
    if (!this.filtered.length) {
      this.list.append(el("div", { class: "combo-empty", text: this.emptyText }));
    }
    this.filtered.forEach((item, index) => {
      const option = el("div", {
        class: "combo-option",
        role: "option",
        "aria-selected": "false",
      }, [
        el("span", { text: this.itemLabel(item) }),
        el("span", { class: "meta", text: this.itemMeta(item) }),
      ]);
      option.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this.choose(item);
      });
      this.list.append(option);
      if (index === 0) option.classList.add("active");
    });
    this.list.classList.toggle("hidden", false);
    this.input.setAttribute("aria-expanded", "true");
  }

  choose(item) {
    this.input.value = this.itemLabel(item);
    this.close();
    this.onSelect?.(item);
  }

  keydown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (this.list.classList.contains("hidden")) this.render(this.input.value);
      const options = [...this.list.querySelectorAll(".combo-option")];
      if (!options.length) return;
      this.active = (this.active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options.forEach((node, index) => node.classList.toggle("active", index === this.active));
      options[this.active].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      const options = [...this.list.querySelectorAll(".combo-option")];
      const chosen = options[this.active] ? this.filtered[this.active] : this.filtered[0];
      if (chosen) {
        event.preventDefault();
        this.choose(chosen);
      }
    } else if (event.key === "Escape") {
      this.close();
    }
  }

  close() {
    this.list.classList.add("hidden");
    this.input.setAttribute("aria-expanded", "false");
  }
}

export function copyText(text) {
  return navigator.clipboard?.writeText(String(text ?? "")).catch(() => {});
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = el("a", { href: url, download: filename });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
