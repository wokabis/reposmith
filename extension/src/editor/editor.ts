/**
 * RepoSmith editor page.
 *
 * A local-first GitHub studio: connect with a token, clone a repository tree
 * into the browser, edit files with syntax highlighting and live preview,
 * stage changes locally and commit them atomically via the Git Data API.
 * The AI copilot can read/statge files through tools but never commits.
 */
import { createClient, encodeUtf8Base64, type GithubClient } from "../lib/github.js";
import { WorkspaceService } from "../lib/workspace.js";
import { loadSettings, loadSecrets, saveSettings, saveSecrets } from "../lib/storage.js";
import {
  detectLanguage, isBinaryPath, normalizePath, listDirectoriesUnder,
  filesInDirectory, filesUnder, basename, dirname,
} from "../lib/paths.js";
import { highlightToHtml, escapeHtml } from "../lib/highlight.js";
import { renderMarkdown, isMarkdownPath, htmlToMarkdown, markdownToEditableHtml } from "../lib/markdown.js";
import { sanitizeHtml, buildPreviewDocument, dataUrlFromBase64, mimeTypeForPath } from "../lib/sanitize.js";
import { PROVIDER_PRESETS, resolveProvider, parseHeaderOverrides, describeAuth } from "../lib/providers.js";
import { chat, runAgent, generateImage, fetchModels, testProvider, extractCodeBlocks, selectToolDefinitions } from "../lib/ai.js";
import type { ChatMessage, PreviewMode, Provider, RepoSummary, Settings, Secrets, ToolContext } from "../types.js";
import { runtimeUrl, openTab } from "../lib/chrome.js";

// UI components
import { h, qs, clear, debounce, isEditableTarget, matchesShortcut, shortcutLabel, copyText } from "../ui/dom.js";
import { createButton, setLoading, busy } from "../ui/button.js";
import { createSegmented, createSwitch, type SegmentedControl } from "../ui/field.js";
import { Combobox } from "../ui/combobox.js";
import { toast, toastError } from "../ui/toast.js";
import { openDialog, confirmDialog, promptDialog } from "../ui/dialog.js";
import { openMenu } from "../ui/menu.js";
import { attachTooltip } from "../ui/tooltip.js";
import { FileTree } from "../ui/tree.js";
import { openPalette, type PaletteItem } from "../ui/palette.js";
import { icon } from "../ui/icons.js";

const fetchImpl = (input: string, init?: RequestInit): Promise<Response> => fetch(input, init);

interface Tab {
  path: string;
  content: string;
  savedContent: string;
  sha: string | null;
  language: string;
}

const state = {
  settings: await loadSettings() as Settings,
  secrets: await loadSecrets() as Secrets,
  client: null as GithubClient | null,
  workspace: null as WorkspaceService | null,
  repos: [] as RepoSummary[],
  tabs: [] as Tab[],
  activePath: "",
  dirty: new Set<string>(),
  lastCode: "",
  lastResponse: "",
  branch: "",
  folder: "",
  richMode: false,
  copilotOpen: false,
};

const dom = {
  repo: qs<HTMLInputElement>("#repoInput"),
  folder: qs<HTMLInputElement>("#folderInput"),
  file: qs<HTMLInputElement>("#fileInput"),
  treeSearch: qs<HTMLInputElement>("#treeSearch"),
  changes: qs<HTMLElement>("#changes"),
  changeCount: qs<HTMLElement>("#changeCount"),
  repoName: qs<HTMLElement>("#repoName"),
  branchName: qs<HTMLElement>("#branchName"),
  tabs: qs<HTMLElement>("#tabs"),
  code: qs<HTMLTextAreaElement>("#code"),
  highlight: qs<HTMLElement>("#highlight"),
  gutter: qs<HTMLElement>("#gutter"),
  preview: qs<HTMLElement>("#previewPane"),
  empty: qs<HTMLElement>("#emptyState"),
  editorArea: qs<HTMLElement>("#editorArea"),
  commitMessage: qs<HTMLTextAreaElement>("#commitMessage"),
  newBranch: qs<HTMLInputElement>("#newBranch"),
  connect: qs<HTMLElement>("#connect"),
  tokenInput: qs<HTMLInputElement>("#tokenInput"),
  connectError: qs<HTMLElement>("#connectError"),
  statusRepo: qs<HTMLElement>("#statusRepo"),
  statusLang: qs<HTMLElement>("#statusLang"),
  statusCursor: qs<HTMLElement>("#statusCursor"),
  statusSave: qs<HTMLElement>("#statusSave"),
  statusRate: qs<HTMLElement>("#statusRate"),
  copilot: qs<HTMLElement>("#copilot"),
  provider: qs<HTMLSelectElement>("#providerSelect"),
  model: qs<HTMLInputElement>("#modelInput"),
  apiKey: qs<HTMLInputElement>("#apiKeyInput"),
  authHint: qs<HTMLElement>("#authHint"),
  extraHeaders: qs<HTMLTextAreaElement>("#extraHeaders"),
  chatLog: qs<HTMLElement>("#chatLog"),
  chatInput: qs<HTMLTextAreaElement>("#chatInput"),
  imagePrompt: qs<HTMLInputElement>("#imagePrompt"),
  imageResult: qs<HTMLElement>("#imageResult"),
  modelList: qs("#modelList"),
  rich: qs<HTMLElement>("#richEditor"),
  layout: qs<HTMLElement>("#layout"),
  sidebar: qs<HTMLElement>("#sidebar"),
  scrim: qs<HTMLElement>("#scrim"),
};

const root = document.documentElement;

function applySettings(): void {
  root.dataset.theme = state.settings.theme;
  root.dataset.density = state.settings.density;
  root.style.setProperty("--editor-size", `${state.settings.fontSize}px`);
  root.style.setProperty("--rs-tab-size", String(state.settings.tabSize));
  root.style.setProperty("--rs-sidebar-w", `${state.settings.sidebarWidth}px`);
  root.style.setProperty("--rs-copilot-w", `${state.settings.copilotWidth}px`);
  dom.code.wrap = state.settings.wordWrap ? "soft" : "off";
  dom.code.dataset.wrap = state.settings.wordWrap ? "on" : "off";
  dom.highlight.dataset.wrap = dom.code.dataset.wrap;
  positionResizers();
}

dom.repo.value = state.settings.lastRepo || "";
dom.folder.placeholder = "(root)";
dom.extraHeaders.value = state.settings.extraHeaders || "{}";
qs("#kbdPaletteHint").append(h("span", { class: "rs-kbd", text: shortcutLabel("Mod+K") }));
qs("#kbdOpenHint").append(h("span", { class: "rs-kbd", text: shortcutLabel("Mod+P") }));
qs("#shortcutsHint").innerHTML = `<span class="rs-kbd">${shortcutLabel("Mod+K")}</span> commands · <span class="rs-kbd">?</span> shortcuts`;

// ---- Comboboxes (funnel) -----------------------------------------------------

const repoCombo = new Combobox(dom.repo, {
  placeholder: "owner/repo",
  emptyText: "Type owner/repo or pick a repository",
  onSelect: (item) => { void openRepo(item.value); },
});
const folderCombo = new Combobox(dom.folder, {
  placeholder: "(root)",
  emptyText: "No folders",
  onSelect: (item) => selectFolder(item.value),
});
const fileCombo = new Combobox(dom.file, {
  placeholder: "Select a file",
  emptyText: "No files in this folder",
  onSelect: (item) => openFile(item.value),
});
dom.repo.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && dom.repo.value.includes("/")) void openRepo(dom.repo.value.trim());
});

// ---- Tree --------------------------------------------------------------------

function isDirPath(path: string): boolean {
  const ws = state.workspace;
  return ws ? ws.paths.some((p) => p.startsWith(`${path}/`)) : false;
}

const tree = new FileTree(qs("#treeMount"), {
  emptyText: "No repository open. Connect GitHub and pick a repository above.",
  onSelect: (path) => {
    if (!isDirPath(path)) openFile(path);
    dom.file.value = basename(path);
  },
  onOpen: (path) => openFile(path),
});

function refreshTreePaths(): void {
  const paths = state.workspace?.paths ?? [];
  const shown = state.folder ? filesUnder(paths, state.folder) : paths;
  tree.setPaths(shown, { expandFirstLevel: true });
  tree.setFilter(dom.treeSearch.value);
}

// ---- Responsive layout -------------------------------------------------------

const mobileQuery = window.matchMedia("(max-width: 900px)");
const isMobile = (): boolean => mobileQuery.matches;

function syncScrim(): void {
  const sidebarOpen = dom.sidebar.dataset.open === "true";
  const show = isMobile() && (sidebarOpen || state.copilotOpen);
  dom.scrim.classList.toggle("rs-hidden", !show);
}
function openSidebar(): void {
  dom.sidebar.dataset.open = "true";
  filesToggleBtn.setAttribute("aria-expanded", "true");
  syncScrim();
}
function closeSidebar(): void {
  dom.sidebar.dataset.open = "false";
  filesToggleBtn.setAttribute("aria-expanded", "false");
  syncScrim();
}
function setCopilotOpen(open: boolean): void {
  state.copilotOpen = open;
  dom.layout.dataset.copilot = open ? "open" : "closed";
  dom.copilot.classList.toggle("rs-hidden", !open);
  copilotResizer.hidden = !open || isMobile();
  aiToggleBtn.setAttribute("aria-pressed", String(open));
  positionResizers();
  syncScrim();
}
function closeCopilot(): void { setCopilotOpen(false); }

dom.scrim.addEventListener("click", () => { closeSidebar(); closeCopilot(); });
mobileQuery.addEventListener("change", () => { syncScrim(); positionResizers(); });

// ---- Resizers ----------------------------------------------------------------

const sidebarResizer = qs<HTMLElement>("#sidebarResizer");
const copilotResizer = qs<HTMLElement>("#copilotResizer");

function positionResizers(): void {
  const desktop = !isMobile();
  sidebarResizer.hidden = !desktop;
  copilotResizer.hidden = !desktop || !state.copilotOpen;
  sidebarResizer.style.left = `calc(${state.settings.sidebarWidth}px - 4px)`;
  copilotResizer.style.left = `calc(100% - ${state.settings.copilotWidth}px - 4px)`;
}

function setupResizer(el: HTMLElement, get: () => number, apply: (v: number) => void, save: () => void): void {
  let startX = 0;
  let startVal = 0;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "true";
    startX = e.clientX;
    startVal = get();
    const move = (ev: PointerEvent): void => {
      const delta = ev.clientX - startX;
      // Copilot resizer sits on the left edge of the panel: dragging left widens it.
      apply(el === copilotResizer ? startVal - delta : startVal + delta);
    };
    const up = (): void => {
      delete el.dataset.dragging;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      save();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  });
  el.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowLeft" ? -8 : e.key === "ArrowRight" ? 8 : 0;
    if (!step) return;
    e.preventDefault();
    apply(get() + (el === copilotResizer ? -step : step));
    save();
  });
}

const saveWidths = debounce(() => {
  void saveSettings({ sidebarWidth: state.settings.sidebarWidth, copilotWidth: state.settings.copilotWidth });
}, 350);

setupResizer(sidebarResizer, () => state.settings.sidebarWidth, (v) => {
  state.settings.sidebarWidth = Math.min(420, Math.max(220, Math.round(v)));
  root.style.setProperty("--rs-sidebar-w", `${state.settings.sidebarWidth}px`);
  positionResizers();
}, saveWidths);

setupResizer(copilotResizer, () => state.settings.copilotWidth, (v) => {
  state.settings.copilotWidth = Math.min(560, Math.max(300, Math.round(v)));
  root.style.setProperty("--rs-copilot-w", `${state.settings.copilotWidth}px`);
  positionResizers();
}, saveWidths);

// ---- GitHub connection -------------------------------------------------------

function updateRateStatus(): void {
  const rl = state.client?.rateLimit;
  dom.statusRate.textContent = rl && rl.limit !== null ? `API ${rl.remaining}/${rl.limit}` : "";
}

async function connect(token: string): Promise<void> {
  state.client = createClient({ token });
  const user = await state.client.getAuthenticatedUser();
  state.secrets = await saveSecrets({ githubToken: token });
  state.workspace = new WorkspaceService({ client: state.client, onChange: () => { void renderChanges(); } });
  dom.connect.classList.add("rs-hidden");
  updateRateStatus();
  await loadRepos();
  toast(`Connected as ${user.login}`, "success");
}

async function loadRepos(): Promise<void> {
  if (!state.client) return;
  try {
    state.repos = await state.client.listRepos();
    repoCombo.setItems(state.repos.map((repo) => ({
      value: repo.fullName, label: repo.fullName,
      meta: repo.private ? "private" : repo.description ? repo.description.slice(0, 42) : "",
    })));
    if (!dom.repo.value && state.repos[0]) dom.repo.value = state.repos[0].fullName;
    if (state.settings.lastRepo) await openRepo(state.settings.lastRepo);
  } catch (error) {
    toastError(error);
  } finally {
    updateRateStatus();
  }
}

async function openRepo(fullName: string): Promise<void> {
  if (!state.workspace) return;
  const clean = String(fullName || "").trim();
  const slash = clean.indexOf("/");
  if (slash <= 0 || slash === clean.length - 1) {
    if (clean) toast("Enter a repository as owner/repo.", "error");
    return;
  }
  const owner = clean.slice(0, slash);
  const name = clean.slice(slash + 1);
  try {
    const summary = await state.workspace.openRepo({
      owner, name, ref: state.settings.lastBranch,
      cacheMaxAgeMinutes: state.settings.cacheMaxAgeMinutes,
    });
    state.branch = summary.branch;
    dom.repoName.textContent = summary.fullName;
    dom.branchName.textContent = summary.branch;
    dom.statusRepo.textContent = `${summary.fullName} · ${summary.branch} · ${summary.fileCount} files`;
    dom.repo.setAttribute("aria-label", `Repository ${summary.fullName}`);
    folderCombo.setItems([
      { value: "", label: "(root)", meta: "repository root" },
      ...listDirectoriesUnder(state.workspace!.paths).map((dir) => ({
        value: dir, label: dir,
        meta: `${filesInDirectory(state.workspace!.paths, dir).length} files`,
      })),
    ]);
    selectFolder("");
    refreshTreePaths();
    state.settings = await saveSettings({ lastRepo: summary.fullName, lastBranch: summary.branch });
    toast(`Cloned ${summary.fullName} into the browser`, "success");
  } catch (error) {
    toastError(error);
  } finally {
    updateRateStatus();
  }
}

function selectFolder(folder: string): void {
  state.folder = folder;
  dom.folder.value = folder || "(root)";
  const files = filesInDirectory(state.workspace?.paths ?? [], folder);
  fileCombo.setItems(files.map((path) => ({ value: path, label: basename(path), meta: dirname(path) || "(root)" })));
  refreshTreePaths();
}

// ---- Tabs --------------------------------------------------------------------

function activeTab(): Tab | null {
  return state.tabs.find((t) => t.path === state.activePath) ?? null;
}

function renderTabs(): void {
  clear(dom.tabs);
  for (const tab of state.tabs) {
    const isActive = tab.path === state.activePath;
    const label = h("span", { class: "rs-tab__label", text: basename(tab.path) });
    const dirtyDot = state.dirty.has(tab.path) ? h("span", { class: "rs-tab__dirty", attrs: { "aria-label": "Unsaved changes" } }) : null;
    const closeBtn = h("button", {
      class: "rs-tab__close",
      attrs: { type: "button", "aria-label": `Close ${basename(tab.path)}` },
      on: {
        click: (e) => { e.stopPropagation(); closeTab(tab.path); },
      },
    }, icon("x", 11));
    const tabEl = h("div", {
      class: "rs-tab",
      attrs: {
        role: "tab", tabindex: isActive ? "0" : "-1",
        "aria-selected": String(isActive), title: tab.path,
      },
    }, label, dirtyDot, closeBtn);
    tabEl.dataset.path = tab.path;
    tabEl.addEventListener("click", () => activateTab(tab.path));
    tabEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activateTab(tab.path); }
    });
    tabEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openMenu(tabEl, [
        { label: "Close tab", icon: "x", onSelect: () => closeTab(tab.path) },
        { label: "Close other tabs", icon: "x", onSelect: () => closeOtherTabs(tab.path) },
        { type: "separator" },
        { label: "Copy path", icon: "file", onSelect: () => { void copyText(tab.path).then((ok) => toast(ok ? "Path copied" : "Copy failed", ok ? "success" : "error")); } },
      ]);
    });
    dom.tabs.append(tabEl);
  }
}

function closeTab(path: string): void {
  state.tabs = state.tabs.filter((t) => t.path !== path);
  state.dirty.delete(path);
  if (state.activePath === path) {
    const next = state.tabs[state.tabs.length - 1];
    if (next) { activateTab(next.path); return; }
    state.activePath = "";
    state.richMode = false;
    dom.empty.classList.remove("rs-hidden");
    dom.editorArea.hidden = true;
    dom.statusLang.textContent = "—";
    dom.statusSave.textContent = "Saved";
  }
  renderTabs();
}

function closeOtherTabs(keep: string): void {
  state.tabs = state.tabs.filter((t) => t.path === keep);
  for (const p of [...state.dirty]) if (p !== keep) state.dirty.delete(p);
  renderTabs();
}

// ---- Editor core ---------------------------------------------------------------

async function openFile(path: string): Promise<void> {
  const ws = state.workspace;
  if (!ws) return;
  const clean = normalizePath(path);
  if (!clean) return;
  if (isBinaryPath(clean)) {
    void previewBinaryFile(clean);
    toast("Binary file — preview only", "info");
    return;
  }
  if (state.tabs.some((t) => t.path === clean)) { activateTab(clean); return; }
  try {
    const file = await ws.loadFile(clean, { cacheMaxAgeMinutes: state.settings.cacheMaxAgeMinutes });
    const existing = state.tabs.find((t) => t.path === clean);
    if (!existing) {
      state.tabs.push({ path: clean, content: file.content, savedContent: file.content, sha: file.sha, language: detectLanguage(clean) });
    }
    activateTab(clean);
    dom.file.value = basename(clean);
    if (isMobile()) closeSidebar();
  } catch (error) {
    toastError(error);
  }
}

function activateTab(path: string): void {
  const tab = state.tabs.find((t) => t.path === path);
  if (!tab) return;
  state.activePath = path;
  dom.empty.classList.add("rs-hidden");
  dom.editorArea.hidden = false;
  dom.code.value = tab.content;
  dom.code.readOnly = false;
  // Rich text only for Markdown; default follows the setting for new activations.
  const wantRich = isMarkdownPath(path) && (state.richMode || state.settings.wysiwygDefault);
  setRichMode(wantRich && isMarkdownPath(path) ? wantRich : isMarkdownPath(path) && state.settings.wysiwygDefault, { silent: true });
  updateEditor();
  updatePreview();
  renderTabs();
  tree.setSelected(path);
  dom.statusLang.textContent = tab.language;
  dom.statusSave.textContent = state.dirty.has(path) ? "Unsaved" : "Saved";
  updateRichToggle();
}

function setRichMode(on: boolean, opts: { silent?: boolean } = {}): void {
  const tab = activeTab();
  const enable = on && Boolean(tab) && isMarkdownPath(tab?.path ?? "");
  if (enable && tab) {
    if (!opts.silent || dom.rich.textContent !== "") {
      dom.rich.innerHTML = markdownToEditableHtml(tab.content);
    }
    dom.rich.classList.remove("rs-hidden");
    dom.code.classList.add("rs-hidden");
    dom.highlight.classList.add("rs-hidden");
    dom.gutter.classList.add("rs-hidden");
    dom.preview.classList.add("rs-hidden");
    state.richMode = true;
  } else {
    if (state.richMode && tab) {
      const md = htmlToMarkdown(dom.rich.innerHTML);
      if (md !== tab.content) {
        tab.content = md;
        dom.code.value = md;
        markDirty(tab, md !== tab.savedContent);
      }
    }
    dom.rich.classList.add("rs-hidden");
    dom.code.classList.remove("rs-hidden");
    dom.highlight.classList.remove("rs-hidden");
    dom.gutter.classList.remove("rs-hidden");
    state.richMode = false;
    updateEditor();
    updatePreview();
  }
  updateRichToggle();
}

const richToggleMount = qs("#richToggleMount");
let richToggleBtn: HTMLButtonElement | null = null;
function updateRichToggle(): void {
  const tab = activeTab();
  const show = Boolean(tab) && isMarkdownPath(tab?.path ?? "");
  richToggleMount.classList.toggle("rs-hidden", !show);
  if (richToggleBtn) {
    richToggleBtn.textContent = "";
    richToggleBtn.append(icon(state.richMode ? "code" : "file", 14), h("span", { text: state.richMode ? "Code" : "Rich text" }));
    richToggleBtn.setAttribute("aria-pressed", String(state.richMode));
  }
}

function markDirty(tab: Tab, dirty: boolean): void {
  const was = state.dirty.has(tab.path);
  if (dirty) state.dirty.add(tab.path);
  else state.dirty.delete(tab.path);
  if (was !== dirty) {
    dom.statusSave.textContent = dirty ? "Unsaved" : "Saved";
    renderTabs();
    void renderChanges();
  }
}

function updateEditor(): void {
  const tab = activeTab();
  if (!tab) return;
  const text = dom.code.value;
  dom.highlight.innerHTML = highlightToHtml(text, tab.language) + "\n";
  const lines = text.split("\n").length;
  let gutterText = "";
  for (let i = 1; i <= lines; i += 1) gutterText += `${i}\n`;
  dom.gutter.textContent = gutterText;
  const pos = dom.code.selectionStart ?? 0;
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  const col = pos - before.lastIndexOf("\n");
  dom.statusCursor.textContent = `Ln ${line}, Col ${col}`;
}

dom.code.addEventListener("input", () => {
  const tab = activeTab();
  if (!tab) return;
  tab.content = dom.code.value;
  markDirty(tab, tab.content !== tab.savedContent);
  updateEditor();
  schedulePreview();
});

const schedulePreview = debounce(() => updatePreview(), 220);

dom.code.addEventListener("scroll", () => {
  dom.highlight.scrollTop = dom.code.scrollTop;
  dom.highlight.scrollLeft = dom.code.scrollLeft;
  dom.gutter.scrollTop = dom.code.scrollTop;
});
dom.code.addEventListener("click", updateEditor);
dom.code.addEventListener("keyup", updateEditor);

dom.code.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    void saveActive();
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const spaces = " ".repeat(Math.max(1, state.settings.tabSize));
    dom.code.setRangeText(spaces, dom.code.selectionStart, dom.code.selectionEnd, "end");
    dom.code.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  // Auto-close brackets/quotes (simple, safe subset)
  if (state.settings.autoCloseBrackets && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };
    const close = pairs[event.key];
    if (close) {
      const start = dom.code.selectionStart;
      const end = dom.code.selectionEnd;
      const next = dom.code.value[start] ?? "";
      if (start === end && next === close) {
        // typing over the auto-inserted closer
        event.preventDefault();
        dom.code.setSelectionRange(start + 1, start + 1);
        return;
      }
      if (start === end && !/[A-Za-z0-9_]/.test(next)) {
        event.preventDefault();
        dom.code.setRangeText(event.key + close, start, end, "end");
        dom.code.setSelectionRange(start + 1, start + 1);
        dom.code.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }
});

// Rich editor sync back to Markdown
const syncRich = debounce(() => {
  const tab = activeTab();
  if (!tab || !state.richMode) return;
  try {
    const md = htmlToMarkdown(dom.rich.innerHTML);
    if (md !== tab.content) {
      tab.content = md;
      dom.code.value = md;
      markDirty(tab, md !== tab.savedContent);
    }
  } catch (error) {
    toastError(error);
  }
}, 300);
dom.rich.addEventListener("input", syncRich);

async function saveActive(): Promise<void> {
  const tab = activeTab();
  const ws = state.workspace;
  if (!tab || !ws) return;
  try {
    await ws.stageFile({ path: tab.path, content: tab.content, baseSha: tab.sha });
    tab.savedContent = tab.content;
    state.dirty.delete(tab.path);
    dom.statusSave.textContent = "Staged";
    renderTabs();
    await renderChanges();
    toast("Saved locally — commit to publish", "success");
  } catch (error) {
    toastError(error);
  }
}

// ---- Preview -------------------------------------------------------------------

function updatePreview(): void {
  const tab = activeTab();
  const pane = dom.preview;
  if (!tab) { pane.classList.add("rs-hidden"); return; }
  const mode = state.settings.previewMode;
  const show = mode !== "editor" && !state.richMode;
  pane.classList.toggle("rs-hidden", !show);
  dom.editorArea.dataset.preview = mode;
  if (!show) return;
  const { content, path } = tab;
  const language = detectLanguage(path);
  try {
    if (isBinaryPath(path)) {
      void previewBinaryFile(path);
    } else if (isMarkdownPath(path)) {
      pane.innerHTML = renderMarkdown(content);
    } else if (language === "html") {
      clear(pane);
      const frame = h("iframe", { attrs: { title: "HTML preview", sandbox: "" } });
      frame.srcdoc = buildPreviewDocument(sanitizeHtml(content.replace(/<script[\s\S]*?<\/script>/gi, "")));
      pane.append(frame);
    } else if (language === "json") {
      let pretty = content;
      try { pretty = JSON.stringify(JSON.parse(content), null, 2); } catch { /* keep raw */ }
      pane.innerHTML = `<pre>${highlightToHtml(pretty, "json")}</pre>`;
    } else if (language === "table") {
      pane.append(csvToTable(content));
    } else if (language === "svg") {
      clear(pane);
      pane.append(h("img", { attrs: { alt: "SVG preview", src: `data:image/svg+xml;base64,${encodeUtf8Base64(content)}` } }));
    } else {
      pane.innerHTML = `<pre>${highlightToHtml(content, language)}</pre>`;
    }
  } catch {
    pane.innerHTML = `<pre>${escapeHtml(content)}</pre>`;
  }
}

async function previewBinaryFile(path: string): Promise<void> {
  const ws = state.workspace;
  if (!ws) return;
  dom.preview.classList.remove("rs-hidden");
  dom.editorArea.dataset.preview = "split";
  try {
    const file = await ws.loadFile(path, { cacheMaxAgeMinutes: state.settings.cacheMaxAgeMinutes });
    clear(dom.preview);
    if (file.binary) {
      dom.preview.append(h("img", {
        attrs: { alt: basename(path), src: dataUrlFromBase64(file.content, mimeTypeForPath(path)) },
      }));
    } else {
      const pre = h("pre", {}); pre.textContent = file.content;
      dom.preview.append(pre);
    }
  } catch (error) {
    toastError(error);
  }
}

function csvToTable(text: string): HTMLTableElement {
  const rows = text.trim().split(/\r?\n/).slice(0, 200).map((row) => row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));
  const table = h("table");
  rows.forEach((cells, r) => {
    const tr = h("tr");
    for (const cell of cells) {
      const td = h(r === 0 ? "th" : "td", { text: cell.replace(/^"|"$/g, "") });
      tr.append(td);
    }
    table.append(tr);
  });
  return table;
}

// ---- Changes & commit ------------------------------------------------------------

async function renderChanges(): Promise<void> {
  const ws = state.workspace;
  if (!ws) return;
  const changes = await ws.listChanges();
  dom.changeCount.textContent = String(changes.length);
  clear(dom.changes);
  if (!changes.length) {
    dom.changes.append(h("p", { class: "rs-hint", text: "Nothing staged yet. Press Ctrl/⌘+S in the editor to stage the open file.", style: { padding: "0 var(--rs-space-2)" } }));
  }
  for (const change of changes) {
    const status = h("span", { class: "rs-change-status", text: change.status === "added" ? "added" : change.status === "deleted" ? "deleted" : "modified" });
    status.dataset.status = change.status;
    const pathBtn = h("button", {
      class: "rs-change-path",
      attrs: { type: "button", title: change.path },
      text: change.path,
      on: { click: () => { void openFile(change.path); } },
    });
    pathBtn.style.background = "transparent";
    pathBtn.style.border = "0";
    pathBtn.style.textAlign = "left";
    pathBtn.style.color = "inherit";
    pathBtn.style.font = "inherit";
    const unstage = h("button", {
      class: "rs-btn rs-btn--icon",
      attrs: { type: "button", "aria-label": `Unstage ${change.path}`, title: "Unstage" },
      dataset: { variant: "ghost", size: "sm" },
      on: { click: () => { void ws.unstage(change.path).then(() => renderChanges()); } },
    }, icon("x", 12));
    dom.changes.append(h("div", { class: "rs-change-item" }, status, pathBtn, unstage));
  }
  const changed = new Set<string>([...state.dirty, ...changes.map((c) => c.path)]);
  tree.setChanged(changed);
  tree.refresh();
}

async function commit(): Promise<void> {
  const ws = state.workspace;
  if (!ws) return;
  const message = dom.commitMessage.value.trim();
  if (!message) { toast("Write a commit message first.", "error"); dom.commitMessage.focus(); return; }
  const changes = await ws.listChanges();
  if (!changes.length) { toast("There are no staged changes.", "info"); return; }
  if (state.settings.confirmCommits) {
    const ok = await confirmDialog({
      title: "Commit changes?",
      message: `Commit ${changes.length} file(s) to ${state.branch || "the current branch"} on GitHub?`,
      confirmLabel: "Commit", danger: false,
    });
    if (!ok) return;
  }
  const btns = [commitBtn, commitTopBtn].filter(Boolean) as HTMLButtonElement[];
  btns.forEach((b) => setLoading(b, true, "Committing…"));
  try {
    const result = await ws.commit({ message, newBranch: dom.newBranch.value.trim() });
    state.branch = result.branch;
    dom.newBranch.value = "";
    dom.commitMessage.value = "";
    for (const t of state.tabs) t.savedContent = t.content;
    state.dirty.clear();
    dom.statusSave.textContent = "Committed";
    toast(`Committed ${result.sha.slice(0, 7)} · ${result.files.length} file(s)`, "success");
    dom.branchName.textContent = result.branch;
    const summary = ws.summary();
    if (summary) {
      dom.statusRepo.textContent = `${summary.fullName} · ${summary.branch} · ${summary.fileCount} files`;
      folderCombo.setItems([
        { value: "", label: "(root)", meta: "repository root" },
        ...listDirectoriesUnder(ws.paths).map((dir) => ({ value: dir, label: dir, meta: `${filesInDirectory(ws.paths, dir).length} files` })),
      ]);
      selectFolder(state.folder);
    }
    await renderChanges();
    renderTabs();
  } catch (error) {
    toastError(error);
  } finally {
    btns.forEach((b) => setLoading(b, false));
    updateRateStatus();
  }
}

// ---- Preview mode segmented control -------------------------------------------

let previewSegmented: SegmentedControl<PreviewMode> | null = null;
function setPreviewMode(mode: PreviewMode, save = true): void {
  state.settings.previewMode = mode;
  dom.editorArea.dataset.preview = mode;
  previewSegmented?.setValue(mode);
  updatePreview();
  if (save) void saveSettings({ previewMode: mode });
}

// ---- AI copilot -----------------------------------------------------------------

function currentProvider(): Provider {
  return resolveProvider(dom.provider.value, { customProviders: state.settings.customProviders });
}
function apiKeyFor(providerId: string): string {
  return state.secrets.providerKeys?.[providerId] ?? "";
}

function fillModelList(models: readonly string[]): void {
  clear(dom.modelList);
  for (const model of models) {
    dom.modelList.append(h("option", { attrs: { value: model } }));
  }
}

function renderProviders(): void {
  clear(dom.provider);
  const providers: Provider[] = [
    ...PROVIDER_PRESETS.filter((p) => p.id !== "custom"),
    ...state.settings.customProviders.map((p) => resolveProvider(p.id, { customProviders: state.settings.customProviders })),
  ];
  for (const item of providers) {
    dom.provider.append(h("option", { attrs: { value: item.id }, text: `${item.name} — ${item.badge ?? describeAuth(item)}` }));
  }
  if (state.settings.customProviders.length) {
    dom.provider.append(h("option", { attrs: { value: "custom" }, text: "Custom endpoint" }));
  }
  dom.provider.value = state.settings.providerId || "pollinations";
  syncProvider();
}

function syncProvider(): void {
  const active = currentProvider();
  dom.authHint.textContent = `· ${describeAuth(active)}`;
  dom.model.value = state.settings.providerModel || active.defaultModel || "";
  dom.apiKey.value = apiKeyFor(active.id);
  fillModelList(active.models ?? []);
}

async function fetchModelList(): Promise<void> {
  const active = currentProvider();
  try {
    const models = await fetchModels({ fetchImpl, provider: active, apiKey: apiKeyFor(active.id), extraHeaders: extraHeaders() });
    fillModelList(models);
    toast(`Loaded ${models.length} models`, "success");
  } catch (error) {
    toastError(error);
  }
}

function extraHeaders(): Record<string, string> {
  const parsed = parseHeaderOverrides(dom.extraHeaders.value);
  if (!parsed.ok) throw new Error(parsed.errors.join(" "));
  return parsed.headers;
}

function appendMessage(role: "user" | "assistant" | "tool" | "error", text: string): HTMLDivElement {
  const node = h("div", { class: "rs-msg" });
  node.dataset.role = role;
  if (role === "assistant") {
    node.innerHTML = renderMarkdown(String(text || ""));
  } else {
    node.textContent = String(text || "");
  }
  dom.chatLog.append(node);
  dom.chatLog.scrollTop = dom.chatLog.scrollHeight;
  return node;
}

async function sendChat(): Promise<void> {
  const prompt = dom.chatInput.value.trim();
  if (!prompt) return;
  const active = currentProvider();
  dom.chatInput.value = "";
  appendMessage("user", prompt);
  const thinking = appendMessage("assistant", "");
  thinking.innerHTML = `<span class="rs-spinner" data-tone="neutral" aria-label="Thinking"></span>`;
  setLoading(sendBtn, true, "Sending…");
  try {
    const secrets = [apiKeyFor(active.id), state.secrets.githubToken].filter(Boolean);
    const messages: ChatMessage[] = [
      { role: "system", content: state.settings.systemPrompt },
      { role: "user", content: prompt },
    ];
    const tab = activeTab();
    if (state.settings.includeOpenFile && tab) {
      messages.push({ role: "user", content: `The open file is ${tab.path}:\n\`\`\`\n${tab.content.slice(0, 12000)}\n\`\`\`` });
    }
    const tools = state.settings.toolsEnabled ? selectToolDefinitions() : [];
    const ws = state.workspace;
    const toolContext: ToolContext = {
      listFiles: async ({ path, recursive }) => {
        if (!ws) throw new Error("No repository is open.");
        return recursive
          ? ws.paths.filter((p) => !path || p.startsWith(`${path}/`) || p === path)
          : filesInDirectory(ws.paths, path);
      },
      readFile: async ({ path }) => {
        if (!ws) throw new Error("No repository is open.");
        const loaded = await ws.loadFile(path);
        return { path: loaded.path, sha: loaded.sha, size: loaded.size, content: loaded.content, encoding: loaded.encoding, binary: loaded.binary };
      },
      writeFile: async ({ path, content }) => {
        if (!ws) throw new Error("No repository is open.");
        await ws.stageFile({ path, content });
        void renderChanges();
      },
      deleteFile: async ({ path }) => {
        if (!ws) throw new Error("No repository is open.");
        await ws.stageDeletion(path);
        void renderChanges();
      },
      searchFiles: async (args) => {
        if (!ws) throw new Error("No repository is open.");
        return ws.search(args);
      },
      repoInfo: async () => ws?.info() ?? null,
    };
    const chatFn = (opts: { messages: ChatMessage[]; tools?: readonly import("../types.js").ToolDefinition[] }) => chat({
      fetchImpl, provider: active, apiKey: apiKeyFor(active.id),
      model: dom.model.value.trim() || active.defaultModel || "",
      messages: opts.messages, tools: opts.tools ?? tools,
      stream: state.settings.streamEnabled,
      temperature: state.settings.temperature, maxTokens: state.settings.maxTokens,
      extraHeaders: extraHeaders(), secrets,
      onDelta: (delta) => {
        thinking.textContent = (thinking.textContent === "" ? delta : thinking.textContent + delta);
        dom.chatLog.scrollTop = dom.chatLog.scrollHeight;
      },
    });
    const result = await runAgent({
      chatFn, messages, tools, toolContext,
      onStep: ({ call }) => appendMessage("tool", `tool: ${call.function.name}`),
    });
    state.lastResponse = result.content;
    thinking.innerHTML = renderMarkdown(result.content || "*(no content)*");
    const blocks = extractCodeBlocks(result.content);
    state.lastCode = blocks[blocks.length - 1]?.code ?? "";
    if (result.truncated) appendMessage("tool", "Stopped after the tool-call budget.");
  } catch (error) {
    thinking.dataset.role = "error";
    thinking.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    setLoading(sendBtn, false);
  }
}

async function generateImageNow(): Promise<void> {
  const prompt = dom.imagePrompt.value.trim();
  if (!prompt) return;
  const ws = state.workspace;
  dom.imageResult.textContent = "Generating…";
  setLoading(imageBtn, true, "Generating…");
  try {
    const image = await generateImage({
      fetchImpl, prompt,
      width: state.settings.imageWidth, height: state.settings.imageHeight,
      seed: state.settings.imageSeed || undefined,
    });
    clear(dom.imageResult);
    const img = h("img", { attrs: { alt: prompt, src: image.dataUrl } });
    const save = createButton({
      label: "Save as image file", variant: "primary", icon: "save",
      onClick: async () => {
        if (!ws) { toast("Open a repository first.", "error"); return; }
        const name = `generated-${Date.now()}.png`;
        await ws.stageFile({ path: name, content: image.dataUrl });
        void renderChanges();
        toast(`Staged ${name}`, "success");
      },
    });
    dom.imageResult.append(img, save);
  } catch (error) {
    dom.imageResult.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    setLoading(imageBtn, false);
  }
}

// ---- Palette & shortcuts ---------------------------------------------------------

function filePaletteItems(): PaletteItem[] {
  const paths = state.workspace?.paths ?? [];
  return paths.map((path) => ({
    id: `open:${path}`,
    label: basename(path),
    hint: dirname(path) || "(root)",
    icon: "file" as const,
    keywords: path,
    group: "Files",
    run: () => { void openFile(path); },
  }));
}

function buildCommands(): PaletteItem[] {
  const items: PaletteItem[] = [
    {
      id: "cmd-new-file", label: "New file…", icon: "filePlus", group: "File", shortcut: "Mod+Shift+N",
      run: () => { void newFileFlow(); },
    },
    {
      id: "cmd-save", label: "Stage current file (save locally)", icon: "save", group: "File", shortcut: "Mod+S",
      run: () => { void saveActive(); },
    },
    {
      id: "cmd-refresh", label: "Refresh repository tree", icon: "refresh", group: "Repository",
      run: () => { void refreshTreeFlow(); },
    },
    {
      id: "cmd-commit", label: "Commit staged changes…", icon: "commit", group: "Repository",
      run: () => { void commit(); },
    },
    {
      id: "cmd-settings", label: "Open settings", icon: "gear", group: "Repository",
      run: () => openTab(runtimeUrl("src/options/options.html")),
    },
    {
      id: "cmd-copilot", label: "Toggle AI copilot", icon: "sparkles", group: "AI", shortcut: "Mod+J",
      run: () => setCopilotOpen(!state.copilotOpen),
    },
    {
      id: "cmd-insert-code", label: "Insert last code block into editor", icon: "code", group: "AI",
      run: () => insertLastCode(),
    },
    {
      id: "cmd-preview-editor", label: "Preview: editor only", icon: "code", group: "View",
      run: () => setPreviewMode("editor"),
    },
    {
      id: "cmd-preview-split", label: "Preview: split view", icon: "columns", group: "View",
      run: () => setPreviewMode("split"),
    },
    {
      id: "cmd-preview-only", label: "Preview: preview only", icon: "eye", group: "View",
      run: () => setPreviewMode("preview"),
    },
    {
      id: "cmd-shortcuts", label: "Keyboard shortcuts", icon: "keyboard", group: "Help", shortcut: "?",
      run: () => showShortcuts(),
    },
  ];
  if (activeTab() && isMarkdownPath(activeTab()?.path ?? "")) {
    items.push({
      id: "cmd-rich", label: state.richMode ? "Switch to code editing" : "Switch to rich-text editing", icon: "file", group: "Editor",
      run: () => setRichMode(!state.richMode),
    });
  }
  return items;
}

function openCommandPalette(): void {
  openPalette({ items: [...buildCommands(), ...filePaletteItems()], placeholder: "Type a command or search files…", title: "Command palette" });
}
function openQuickOpen(): void {
  const items = filePaletteItems();
  openPalette({ items: items.length ? items : buildCommands(), placeholder: "Quick open file…", title: "Quick open file" });
}

function kbdRow(keys: string, label: string): HTMLElement {
  const chips = keys.split("+").map((k) => h("span", { class: "rs-kbd", text: shortcutLabel(k.trim()) }));
  return h("div", { style: { display: "flex", alignItems: "center", gap: "var(--rs-space-4)" } },
    h("span", { style: { display: "flex", gap: "3px", minWidth: "120px" } }, ...chips),
    h("span", { text: label }),
  );
}

function showShortcuts(): void {
  openDialog({
    title: "Keyboard shortcuts",
    width: 460,
    body: [
      h("div", { style: { display: "grid", gap: "var(--rs-space-3)" } },
        kbdRow("Mod+K", "Command palette"),
        kbdRow("Mod+P", "Quick open file"),
        kbdRow("Mod+S", "Stage current file"),
        kbdRow("Mod+Enter", "Commit (in commit box) · Send (in copilot)"),
        kbdRow("Mod+J", "Toggle AI copilot"),
        kbdRow("Tab", "Insert indentation in editor"),
        kbdRow("?", "This shortcuts dialog"),
        kbdRow("Esc", "Close palette / menu / mobile panels"),
      ),
    ],
    actions: [{ label: "Done", variant: "primary", onClick: () => undefined }],
  });
}

function insertLastCode(): void {
  if (!state.lastCode) { toast("No code block in the last answer.", "info"); return; }
  const tab = activeTab();
  if (!tab) { toast("Open a file first.", "error"); return; }
  if (state.richMode) { toast("Switch to code editing to insert code.", "error"); return; }
  dom.code.setRangeText(state.lastCode, dom.code.selectionStart, dom.code.selectionEnd, "end");
  tab.content = dom.code.value;
  markDirty(tab, tab.content !== tab.savedContent);
  updateEditor();
  dom.code.focus();
  toast("Inserted code", "success");
}

async function refreshTreeFlow(): Promise<void> {
  const ws = state.workspace;
  if (!ws) return;
  try {
    await ws.refreshTree();
    const summary = ws.summary();
    if (summary) {
      dom.statusRepo.textContent = `${summary.fullName} · ${summary.branch} · ${summary.fileCount} files`;
      folderCombo.setItems([
        { value: "", label: "(root)", meta: "repository root" },
        ...listDirectoriesUnder(ws.paths).map((dir) => ({ value: dir, label: dir, meta: `${filesInDirectory(ws.paths, dir).length} files` })),
      ]);
      selectFolder(state.folder);
    }
    refreshTreePaths();
    toast("Repository tree refreshed", "success");
  } catch (error) {
    toastError(error);
  }
}

async function newFileFlow(): Promise<void> {
  if (!state.workspace) { toast("Open a repository first.", "error"); return; }
  const path = await promptDialog({
    title: "New file",
    label: "Repository path — e.g. docs/hello.md",
    placeholder: "docs/hello.md",
    confirmLabel: "Create file",
  });
  if (!path) return;
  const clean = normalizePath(path);
  if (!clean) { toast("That path is not valid.", "error"); return; }
  state.tabs = state.tabs.filter((t) => t.path !== clean);
  state.tabs.push({ path: clean, content: "", savedContent: "", sha: null, language: detectLanguage(clean) });
  state.dirty.add(clean);
  activateTab(clean);
  dom.file.value = basename(clean);
  dom.code.focus();
}

// ---- Global keybindings ----------------------------------------------------------

document.addEventListener("keydown", (event) => {
  if (matchesShortcut(event, "Mod+K")) { event.preventDefault(); openCommandPalette(); return; }
  if (matchesShortcut(event, "Mod+P")) { event.preventDefault(); openQuickOpen(); return; }
  if (matchesShortcut(event, "Mod+J")) { event.preventDefault(); setCopilotOpen(!state.copilotOpen); return; }
  if (matchesShortcut(event, "Mod+S") && !isEditableTarget(document.activeElement) && document.activeElement !== dom.code) {
    // Code textarea handles its own Ctrl+S; elsewhere stage too.
    if (!state.richMode) { event.preventDefault(); void saveActive(); }
    return;
  }
  if (event.key === "?" && !isEditableTarget(event.target)) {
    event.preventDefault();
    showShortcuts();
    return;
  }
  if (event.key === "Escape" && isMobile()) { closeSidebar(); closeCopilot(); }
});

dom.chatInput.addEventListener("keydown", (event) => {
  if (matchesShortcut(event, "Mod+Enter")) { event.preventDefault(); void sendChat(); }
});
dom.commitMessage.addEventListener("keydown", (event) => {
  if (matchesShortcut(event, "Mod+Enter")) { event.preventDefault(); void commit(); }
});
dom.tokenInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); connectBtn.click(); }
});

// ---- Static controls (built with the design system) -------------------------------

const refreshBtn = createButton({
  icon: "refresh", iconOnly: true, ariaLabel: "Refresh repository tree", title: "Refresh tree",
  onClick: () => { void refreshTreeFlow(); },
});
qs("#refreshBtnMount").append(refreshBtn);
attachTooltip(refreshBtn, "Refresh tree");

qs("#newFileBtnMount").append(createButton({
  label: "New file", icon: "plus",
  onClick: () => { void newFileFlow(); },
}));

const commitTopBtn = createButton({
  label: "Commit", variant: "primary", icon: "commit",
  onClick: () => { void commit(); },
});
qs("#commitTopBtnMount").append(commitTopBtn);

const commitBtn = createButton({
  label: "Commit to GitHub", variant: "primary", icon: "commit",
  onClick: () => { void commit(); },
});
commitBtn.style.width = "100%";
qs("#commitBtnMount").append(commitBtn);

qs("#discardBtnMount").append(createButton({
  label: "Discard staged changes", variant: "ghost", icon: "undo",
  onClick: async () => {
    const ws = state.workspace;
    if (!ws) return;
    const ok = await confirmDialog({
      title: "Discard staged changes?",
      message: "All locally staged edits will be thrown away. Open files keep their current text in the editor, but nothing stays staged.",
      confirmLabel: "Discard", danger: true,
    });
    if (!ok) return;
    await ws.discardAll();
    state.dirty.clear();
    for (const t of state.tabs) t.savedContent = t.content;
    await renderChanges();
    renderTabs();
    dom.statusSave.textContent = "Saved";
    toast("Staged changes discarded", "info");
  },
}));
qs("#discardBtnMount").firstElementChild?.setAttribute("style", "width:100%");

const filesToggleBtn = createButton({
  icon: "menu", variant: "ghost", iconOnly: true, ariaLabel: "Show files",
  onClick: () => { dom.sidebar.dataset.open === "true" ? closeSidebar() : openSidebar(); },
});
filesToggleBtn.setAttribute("aria-expanded", "false");
filesToggleBtn.setAttribute("aria-controls", "sidebar");
qs("#filesToggleMount").append(filesToggleBtn);

const aiToggleBtn = createButton({
  label: "Copilot", icon: "sparkles", variant: "ghost",
  onClick: () => setCopilotOpen(!state.copilotOpen),
});
aiToggleBtn.setAttribute("aria-pressed", "false");
qs("#aiToggleMount").append(aiToggleBtn);
attachTooltip(aiToggleBtn, `Toggle AI copilot (${shortcutLabel("Mod+J")})`);

const settingsBtn = createButton({
  icon: "gear", variant: "ghost", iconOnly: true, ariaLabel: "Settings", title: "Settings",
  onClick: () => openTab(runtimeUrl("src/options/options.html")),
});
qs("#settingsLinkMount").append(settingsBtn);

qs("#sidebarCloseMount").append(createButton({
  icon: "x", variant: "ghost", iconOnly: true, ariaLabel: "Close files panel",
  onClick: () => closeSidebar(),
}));

const aiCloseBtn = createButton({
  icon: "x", variant: "ghost", iconOnly: true, ariaLabel: "Close copilot",
  onClick: () => closeCopilot(),
});
qs("#aiCloseMount").append(aiCloseBtn);

richToggleBtn = createButton({
  label: "Rich text", icon: "file", variant: "ghost", size: "sm",
  onClick: () => setRichMode(!state.richMode),
});
richToggleBtn.setAttribute("aria-pressed", "false");
qs("#richToggleMount").append(richToggleBtn);

previewSegmented = createSegmented<PreviewMode>({
  ariaLabel: "Preview mode",
  value: state.settings.previewMode,
  options: [
    { value: "editor", label: "Editor", icon: "code" },
    { value: "split", label: "Split", icon: "columns" },
    { value: "preview", label: "Preview", icon: "eye" },
  ],
  onChange: (v) => setPreviewMode(v),
});
qs("#previewModeMount").append(previewSegmented.element);

// Copilot controls
qs("#fetchModelsBtnMount").append(createButton({
  icon: "refresh", iconOnly: true, ariaLabel: "Fetch model list", title: "Fetch models",
  onClick: () => { void fetchModelList(); },
}));

const toolsSwitch = createSwitch({
  label: "Tools", checked: state.settings.toolsEnabled,
  onChange: (v) => { void saveSettings({ toolsEnabled: v }); },
});
qs("#toolsSwitchMount").append(toolsSwitch.element);

const streamSwitch = createSwitch({
  label: "Stream", checked: state.settings.streamEnabled,
  onChange: (v) => { void saveSettings({ streamEnabled: v }); },
});
qs("#streamSwitchMount").append(streamSwitch.element);

qs("#testProviderBtnMount").append(createButton({
  label: "Test connection", variant: "ghost", size: "sm", icon: "check",
  onClick: async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const active = currentProvider();
    await busy(btn, async () => {
      const result = await testProvider({
        fetchImpl, provider: active, apiKey: apiKeyFor(active.id),
        model: dom.model.value.trim(), extraHeaders: extraHeaders(),
      });
      if (result.ok) {
        fillModelList(result.models);
        toast(`Connection OK · ${result.models.length} models · ${result.latencyMs} ms`, "success");
      } else {
        toast(result.error ?? "Connection failed", "error");
      }
    }, "Testing…");
  },
}));

const sendBtn = createButton({
  label: "Send", variant: "primary", icon: "send", shortcut: "Mod+Enter",
  onClick: () => { void sendChat(); },
});
qs("#sendBtnMount").append(sendBtn);
attachTooltip(sendBtn, `Send (${shortcutLabel("Mod+Enter")})`);

qs("#insertCodeBtnMount").append(createButton({
  label: "Insert last code", icon: "code",
  onClick: () => insertLastCode(),
}));

const imageBtn = createButton({
  label: "Generate", icon: "image",
  onClick: () => { void generateImageNow(); },
});
qs("#imageBtnMount").append(imageBtn);

dom.provider.addEventListener("change", () => {
  void saveSettings({ providerId: dom.provider.value }).then(async () => {
    state.settings = await loadSettings();
    syncProvider();
  });
});
dom.model.addEventListener("change", () => {
  void saveSettings({ providerModel: dom.model.value.trim() });
});
dom.apiKey.addEventListener("change", () => {
  void saveSecrets({ providerKeys: { [currentProvider().id]: dom.apiKey.value.trim() } }).then(() => {
    state.secrets.providerKeys[currentProvider().id] = dom.apiKey.value.trim();
    toast("API key saved in this browser only", "success");
  });
});
dom.extraHeaders.addEventListener("change", () => {
  void saveSettings({ extraHeaders: dom.extraHeaders.value });
});

dom.treeSearch.addEventListener("input", () => tree.setFilter(dom.treeSearch.value));

// Connect dialog
const connectBtn = createButton({
  label: "Validate & connect", variant: "primary", icon: "check",
  onClick: async () => {
    const token = dom.tokenInput.value.trim();
    if (!token) { dom.connectError.textContent = "Paste a personal access token first."; return; }
    dom.connectError.textContent = "";
    await busy(connectBtn, async () => {
      try {
        await connect(token);
      } catch (error) {
        dom.connectError.textContent = error instanceof Error ? error.message : String(error);
      }
    }, "Connecting…");
  },
});
connectBtn.style.width = "100%";
qs("#connectBtnMount").append(connectBtn);

// ---- Boot --------------------------------------------------------------------------

applySettings();
updateRichToggle();
renderProviders();
setPreviewMode(state.settings.previewMode, false);
dom.editorArea.dataset.preview = state.settings.previewMode;
if (state.secrets.githubToken) {
  void connect(state.secrets.githubToken).catch(() => {
    dom.connect.classList.remove("rs-hidden");
    dom.connectError.textContent = "Your saved token was rejected. Enter a new one.";
    dom.tokenInput.focus();
  });
} else {
  dom.connect.classList.remove("rs-hidden");
  setTimeout(() => dom.tokenInput.focus(), 50);
}
void renderChanges();
positionResizers();
