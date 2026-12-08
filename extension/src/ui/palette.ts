import { h, shortcutLabel } from "./dom.js";
import { icon, type IconName } from "./icons.js";

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon?: IconName;
  shortcut?: string;
  keywords?: string;
  group?: string;
  run: () => void | Promise<void>;
}

export interface PaletteHandle {
  close(): void;
  readonly element: HTMLElement;
}

function fuzzy(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  const t = text.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.includes(q)) return 70;
  if (t.split(/[\s/_.-]+/).some((w) => w.startsWith(q))) return 60;
  let i = 0;
  for (const ch of q) {
    const at = t.indexOf(ch, i);
    if (at === -1) return 0;
    i = at + 1;
  }
  return 20;
}

/** Command palette (⌘K) / quick open (⌘P): overlay listbox with keyboard nav. */
export function openPalette(options: {
  items: PaletteItem[];
  placeholder?: string;
  title?: string;
  onClose?: () => void;
}): PaletteHandle {
  const overlay = h("div", { class: "rs-palette" });
  const panel = h("div", {
    class: "rs-palette__panel",
    attrs: { role: "dialog", "aria-modal": "true", "aria-label": options.title ?? "Command palette" },
  });
  const listId = `rs-palette-list-${Math.random().toString(36).slice(2, 9)}`;
  const input = h("input", {
    class: "rs-palette__input",
    attrs: {
      type: "text", placeholder: options.placeholder ?? "Type a command or search files…",
      role: "combobox", "aria-expanded": "true", "aria-haspopup": "listbox",
      "aria-controls": listId, autocomplete: "off", spellcheck: "false",
    },
  });
  const searchRow = h("div", { class: "rs-palette__search" }, icon("search", 17), input);
  const list = h("div", { class: "rs-palette__list", attrs: { id: listId, role: "listbox" } });
  const footer = h("div", { class: "rs-palette__footer" },
    h("span", {}, h("span", { class: "rs-kbd", text: "↑↓" }), " navigate"),
    h("span", {}, h("span", { class: "rs-kbd", text: shortcutLabel("Enter") }), " run"),
    h("span", {}, h("span", { class: "rs-kbd", text: "Esc" }), " close"),
  );
  panel.append(searchRow, list, footer);
  overlay.append(panel);

  let filtered: PaletteItem[] = [];
  let active = 0;
  let closed = false;

  function close(): void {
    if (closed) return;
    closed = true;
    overlay.remove();
    document.removeEventListener("keydown", onDocKey, true);
    options.onClose?.();
  }

  function render(): void {
    const query = input.value;
    filtered = options.items
      .map((item) => ({ item, s: fuzzy(query, `${item.label} ${item.keywords ?? ""} ${item.group ?? ""}`) }))
      .filter((e) => e.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 100)
      .map((e) => e.item);
    active = Math.min(active, Math.max(0, filtered.length - 1));
    list.replaceChildren();
    if (!filtered.length) {
      list.append(h("div", { class: "rs-listbox__empty", text: "No matching commands" }));
      return;
    }
    let lastGroup: string | undefined;
    filtered.forEach((item, index) => {
      if (item.group && item.group !== lastGroup) {
        lastGroup = item.group;
        list.append(h("div", { class: "rs-listbox__group", text: item.group }));
      }
      const row = h("div", {
        class: "rs-palette__item",
        attrs: { id: `${listId}-opt-${index}`, role: "option", "aria-selected": String(index === active) },
      });
      if (item.icon) row.append(icon(item.icon, 15));
      row.append(h("span", { class: "rs-palette__item-label", text: item.label }));
      if (item.hint) row.append(h("span", { class: "rs-palette__item-hint", text: item.hint }));
      if (item.shortcut) {
        const keys = item.shortcut.split("+").map((s) => h("span", { class: "rs-kbd", text: shortcutLabel(s.trim()) }));
        row.append(h("span", { style: { display: "flex", gap: "3px" } }, ...keys));
      }
      row.addEventListener("mouseenter", () => { active = index; syncActive(); });
      row.addEventListener("mousedown", (e) => {
        e.preventDefault();
        void run(index);
      });
      list.append(row);
    });
  }

  function syncActive(): void {
    list.querySelectorAll(".rs-palette__item").forEach((node, i) => {
      node.setAttribute("aria-selected", String(i === active));
    });
    input.setAttribute("aria-activedescendant", `${listId}-opt-${active}`);
    list.querySelectorAll(".rs-palette__item")[active]?.scrollIntoView({ block: "nearest" });
  }

  async function run(index: number): Promise<void> {
    const item = filtered[index];
    if (!item) return;
    close();
    await item.run();
  }

  function onDocKey(event: KeyboardEvent): void {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); active = Math.min(active + 1, filtered.length - 1); syncActive(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); active = Math.max(active - 1, 0); syncActive(); }
    else if (event.key === "Enter") { event.preventDefault(); void run(active); }
  }

  input.addEventListener("input", () => { active = 0; render(); syncActive(); });
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });

  document.body.append(overlay);
  document.addEventListener("keydown", onDocKey, true);
  render();
  syncActive();
  input.focus();

  return { close, element: overlay };
}
