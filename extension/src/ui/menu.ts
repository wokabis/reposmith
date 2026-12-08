import { h, shortcutLabel } from "./dom.js";
import { icon, type IconName } from "./icons.js";

export type MenuItem =
  | { type?: "item"; label: string; icon?: IconName; shortcut?: string; tone?: "danger" | "default"; disabled?: boolean; onSelect?: () => void | Promise<void> }
  | { type: "separator" }
  | { type: "label"; label: string };

export interface MenuOptions {
  align?: "start" | "end";
}

function position(menu: HTMLElement, anchor: HTMLElement, align: "start" | "end"): void {
  const rect = anchor.getBoundingClientRect();
  menu.style.visibility = "hidden";
  document.body.append(menu);
  const m = menu.getBoundingClientRect();
  let left = align === "end" ? rect.right - m.width : rect.left;
  left = Math.max(8, Math.min(left, window.innerWidth - m.width - 8));
  let top = rect.bottom + 6;
  if (top + m.height > window.innerHeight - 8) top = rect.top - m.height - 6;
  if (top < 8) top = 8;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.visibility = "";
}

/** Open a context menu anchored to an element. Returns a close function. */
export function openMenu(anchor: HTMLElement, items: MenuItem[], options: MenuOptions = {}): () => void {
  const menu = h("div", { class: "rs-menu", attrs: { role: "menu" } });
  const itemEls: HTMLButtonElement[] = [];

  for (const item of items) {
    if (item.type === "separator") {
      menu.append(h("div", { class: "rs-menu__separator", attrs: { role: "separator" } }));
      continue;
    }
    if (item.type === "label") {
      menu.append(h("div", { class: "rs-menu__label", text: item.label }));
      continue;
    }
    const btn = h("button", {
      class: "rs-menu__item",
      attrs: {
        type: "button", role: "menuitem",
        ...(item.disabled ? { "aria-disabled": "true", disabled: true } : {}),
      },
    });
    if (item.tone === "danger") btn.dataset.tone = "danger";
    if (item.icon) btn.append(icon(item.icon, 14));
    btn.append(h("span", { class: "rs-menu__text", text: item.label }));
    if (item.shortcut) {
      const keys = item.shortcut.split("+").map((s) => h("span", { class: "rs-kbd", text: shortcutLabel(s.trim()) }));
      btn.append(h("span", { class: "rs-menu__shortcut" }, ...keys));
    }
    if (!item.disabled) itemEls.push(btn);
    btn.addEventListener("click", () => {
      if (item.disabled) return;
      close();
      void item.onSelect?.();
    });
    menu.append(btn);
  }

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    menu.remove();
    document.removeEventListener("mousedown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onReposition);
    anchor.removeAttribute("aria-expanded");
  }
  function onOutside(event: Event): void {
    if (!menu.contains(event.target as Node) && event.target !== anchor && !anchor.contains(event.target as Node)) close();
  }
  function onReposition(): void {
    menu.remove();
    position(menu, anchor, options.align ?? "start");
  }
  function onKey(event: KeyboardEvent): void {
    const idx = itemEls.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") { event.preventDefault(); close(); anchor.focus(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); itemEls[(idx + 1) % itemEls.length]?.focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); itemEls[(idx - 1 + itemEls.length) % itemEls.length]?.focus(); }
    else if (event.key === "Home") { event.preventDefault(); itemEls[0]?.focus(); }
    else if (event.key === "End") { event.preventDefault(); itemEls[itemEls.length - 1]?.focus(); }
    else if (event.key === "Tab") { close(); }
  }

  anchor.setAttribute("aria-expanded", "true");
  position(menu, anchor, options.align ?? "start");
  document.addEventListener("mousedown", onOutside, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onReposition);
  itemEls[0]?.focus();
  return close;
}
