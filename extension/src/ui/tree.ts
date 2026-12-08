import { h } from "./dom.js";
import { icon } from "./icons.js";

interface TreeNode {
  name: string;
  path: string;
  kind: "dir" | "file";
  children: TreeNode[];
}

export interface FileTreeOptions {
  paths?: readonly string[];
  changed?: ReadonlySet<string> | readonly string[];
  selected?: string;
  onOpen?: (path: string) => void;
  onSelect?: (path: string) => void;
  emptyText?: string;
}

function buildTree(paths: readonly string[]): TreeNode {
  const root: TreeNode = { name: "", path: "", kind: "dir", children: [] };
  for (const raw of paths) {
    const parts = raw.split("/").filter(Boolean);
    if (!parts.length) continue;
    let node = root;
    let current = "";
    parts.forEach((part, i) => {
      current = current ? `${current}/${part}` : part;
      const isFile = i === parts.length - 1;
      let child = node.children.find((c) => c.name === part && (isFile ? c.kind === "file" : c.kind === "dir"));
      if (!child) {
        child = { name: part, path: current, kind: isFile ? "file" : "dir", children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }
  const sort = (n: TreeNode): void => {
    n.children.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

/**
 * Accessible file tree (roving tabindex, arrows to navigate/expand/collapse,
 * Enter to open). Renders nested folders from a flat path list.
 */
export class FileTree {
  readonly element: HTMLDivElement;
  private paths: readonly string[];
  private readonly opts: FileTreeOptions;
  private expanded = new Set<string>();
  private filter = "";
  private selectedPath = "";
  private changedSet = new Set<string>();
  private rows: Array<{ el: HTMLElement; node: TreeNode; depth: number }> = [];

  constructor(container: HTMLElement, options: FileTreeOptions = {}) {
    this.opts = options;
    this.paths = options.paths ?? [];
    this.selectedPath = options.selected ?? "";
    if (options.changed) this.setChanged(options.changed);
    this.element = h("div", {
      class: "rs-tree",
      attrs: { role: "tree", "aria-label": "Repository files", tabindex: "0" },
    });
    container.append(this.element);
    this.element.addEventListener("keydown", (e) => this.onKeyDown(e));
    this.render();
  }

  setPaths(paths: readonly string[], options: { expandFirstLevel?: boolean } = {}): void {
    this.paths = paths;
    if (options.expandFirstLevel) {
      const root = buildTree(paths);
      for (const child of root.children) if (child.kind === "dir") this.expanded.add(child.path);
    }
    this.render();
  }

  setFilter(query: string): void {
    this.filter = query.trim().toLowerCase();
    this.render();
  }

  setChanged(changed: ReadonlySet<string> | readonly string[]): void {
    this.changedSet = changed instanceof Set ? new Set(changed) : new Set(changed);
  }

  setSelected(path: string): void {
    this.selectedPath = path;
    this.element.querySelectorAll<HTMLElement>(".rs-treeitem").forEach((el) => {
      el.setAttribute("aria-selected", String(el.dataset.path === path));
    });
  }

  refresh(): void { this.render(); }

  private visibleNodes(): Array<{ node: TreeNode; depth: number }> {
    const root = buildTree(this.paths);
    const out: Array<{ node: TreeNode; depth: number }> = [];
    const walk = (node: TreeNode, depth: number, ancestorsExpanded: boolean): void => {
      for (const child of node.children) {
        if (this.filter) {
          const matches = child.path.toLowerCase().includes(this.filter);
          const descendantMatches = (n: TreeNode): boolean =>
            n.kind === "file" ? n.path.toLowerCase().includes(this.filter) : n.children.some(descendantMatches);
          if (!matches && !descendantMatches(child)) continue;
          out.push({ node: child, depth });
          if (child.kind === "dir") walk(child, depth + 1, true);
        } else {
          if (!ancestorsExpanded && depth > 0) continue;
          out.push({ node: child, depth });
          if (child.kind === "dir" && this.expanded.has(child.path)) walk(child, depth + 1, true);
        }
      }
    };
    walk(root, 0, true);
    return out;
  }

  private render(): void {
    const visible = this.visibleNodes();
    this.rows = [];
    this.element.replaceChildren();
    if (!this.paths.length) {
      this.element.append(h("div", { class: "rs-tree-empty", text: this.opts.emptyText ?? "No files. Open a repository to see its files." }));
      return;
    }
    if (!visible.length) {
      this.element.append(h("div", { class: "rs-tree-empty", text: "No files match the filter." }));
      return;
    }
    // group counts for aria-posinset/setsize per depth is complex; set aria-level only (valid ARIA)
    for (const { node, depth } of visible) {
      const isDir = node.kind === "dir";
      const isExpanded = this.expanded.has(node.path);
      const item = h("div", {
        class: "rs-treeitem",
        attrs: {
          role: "treeitem",
          "aria-level": String(depth + 1),
          "aria-selected": String(this.selectedPath === node.path),
          ...(isDir ? { "aria-expanded": String(this.filter ? true : isExpanded) } : {}),
          tabindex: "-1",
          title: node.path,
        },
      });
      item.dataset.path = node.path;
      item.dataset.kind = node.kind;
      item.style.setProperty("--depth", String(depth));
      if (this.changedSet.has(node.path)) item.dataset.status = "modified";

      const twisty = h("span", { class: "rs-treeitem__twisty", attrs: { "aria-hidden": "true" } },
        isDir ? icon("chevronRight", 12) : null);
      const iconWrap = h("span", { class: "rs-treeitem__icon", attrs: { "aria-hidden": "true" } },
        icon(isDir ? (isExpanded || this.filter ? "folderOpen" : "folder") : "file", 14));
      const label = h("span", { class: "rs-treeitem__label", text: node.name });
      item.append(twisty, iconWrap, label);
      if (this.changedSet.has(node.path) && !isDir) {
        item.append(h("span", { class: "rs-treeitem__marker", attrs: { "aria-label": "Changed" } }));
      }

      item.addEventListener("click", () => {
        this.focusRow(item);
        this.select(node);
        if (isDir) this.toggleDir(node, item);
      });
      item.addEventListener("dblclick", () => {
        if (!isDir) this.opts.onOpen?.(node.path);
      });
      this.element.append(item);
      this.rows.push({ el: item, node, depth });
    }
  }

  private focusRow(el: HTMLElement): void {
    this.element.querySelectorAll(".rs-treeitem").forEach((n) => n.setAttribute("tabindex", "-1"));
    el.setAttribute("tabindex", "0");
    el.focus();
  }

  private select(node: TreeNode): void {
    this.selectedPath = node.path;
    this.element.querySelectorAll<HTMLElement>(".rs-treeitem").forEach((el) => {
      el.setAttribute("aria-selected", String(el.dataset.path === node.path));
    });
    this.opts.onSelect?.(node.path);
  }

  private toggleDir(node: TreeNode, el: HTMLElement): void {
    if (this.expanded.has(node.path)) this.expanded.delete(node.path);
    else this.expanded.add(node.path);
    this.render();
    const fresh = this.element.querySelector<HTMLElement>(`.rs-treeitem[data-path="${CSS.escape(node.path)}"]`);
    if (fresh) this.focusRow(fresh);
    void el;
  }

  private activeRow(): HTMLElement | null {
    return document.activeElement instanceof HTMLElement && this.element.contains(document.activeElement)
      ? document.activeElement.closest<HTMLElement>(".rs-treeitem")
      : this.element.querySelector<HTMLElement>(".rs-treeitem[tabindex='0']") ?? this.element.querySelector(".rs-treeitem");
  }

  private onKeyDown(event: KeyboardEvent): void {
    const active = this.activeRow();
    if (!active) return;
    const idx = this.rows.findIndex((r) => r.el === active);
    const row = this.rows[idx];
    if (!row) return;
    const { node } = row;
    const focusIndex = (i: number): void => {
      const target = this.rows[Math.max(0, Math.min(i, this.rows.length - 1))];
      if (target) this.focusRow(target.el);
    };
    switch (event.key) {
      case "ArrowDown": event.preventDefault(); focusIndex(idx + 1); break;
      case "ArrowUp": event.preventDefault(); focusIndex(idx - 1); break;
      case "Home": event.preventDefault(); focusIndex(0); break;
      case "End": event.preventDefault(); focusIndex(this.rows.length - 1); break;
      case "ArrowRight": {
        event.preventDefault();
        if (node.kind === "dir" && !this.expanded.has(node.path) && !this.filter) this.toggleDir(node, active);
        else focusIndex(idx + 1);
        break;
      }
      case "ArrowLeft": {
        event.preventDefault();
        if (node.kind === "dir" && this.expanded.has(node.path) && !this.filter) this.toggleDir(node, active);
        else {
          // focus parent
          const parent = [...this.rows].slice(0, idx).reverse().find((r) => r.depth < row.depth);
          if (parent) this.focusRow(parent.el);
        }
        break;
      }
      case "Enter":
      case " ": {
        event.preventDefault();
        this.select(node);
        if (node.kind === "dir") this.toggleDir(node, active);
        else this.opts.onOpen?.(node.path);
        break;
      }
      default: break;
    }
  }
}
