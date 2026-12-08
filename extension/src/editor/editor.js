import { createClient } from "../lib/github.js";
import { WorkspaceService } from "../lib/workspace.js";
import { loadSettings, loadSecrets, saveSettings, saveSecrets, maskSecret } from "../lib/storage.js";
import { detectLanguage, isBinaryPath, normalizePath, listDirectoriesUnder, filesInDirectory, fuzzyScore } from "../lib/paths.js";
import { highlightToHtml, escapeHtml } from "../lib/highlight.js";
import { renderMarkdown, isMarkdownPath, htmlToMarkdown } from "../lib/markdown.js";
import { sanitizeHtml, buildPreviewDocument, dataUrlFromBase64, mimeTypeForPath } from "../lib/sanitize.js";
import { PROVIDER_PRESETS, resolveProvider, parseHeaderOverrides, buildImageUrl, describeAuth } from "../lib/providers.js";
import { chat, runAgent, generateImage, fetchModels, testProvider, extractCodeBlocks, selectToolDefinitions } from "../lib/ai.js";
import { qs, el, toast, debounce, Combo } from "../lib/ui.js";

const state = {
  settings: await loadSettings(),
  secrets: await loadSecrets(),
  client: null,
  workspace: null,
  repos: [],
  tabs: [],
  activePath: "",
  dirty: new Set(),
  lastCode: "",
  lastResponse: "",
  branch: "",
};

const dom = {
  repo: qs("#repoInput"), folder: qs("#folderInput"), file: qs("#fileInput"),
  tree: qs("#tree"), treeSearch: qs("#treeSearch"), changes: qs("#changes"),
  changeCount: qs("#changeCount"), repoName: qs("#repoName"), branchName: qs("#branchName"),
  tabs: qs("#tabs"), code: qs("#code"), highlight: qs("#highlight"), gutter: qs("#gutter"),
  preview: qs("#previewPane"), empty: qs("#emptyState"), editorArea: qs("#editorArea"),
  commitMessage: qs("#commitMessage"), newBranch: qs("#newBranch"),
  connect: qs("#connect"), tokenInput: qs("#tokenInput"),
  statusRepo: qs("#statusRepo"), statusLang: qs("#statusLang"), statusCursor: qs("#statusCursor"),
  statusSave: qs("#statusSave"), statusRate: qs("#statusRate"),
  copilot: qs("#copilot"), provider: qs("#providerSelect"), model: qs("#modelInput"),
  apiKey: qs("#apiKeyInput"), authHint: qs("#authHint"), extraHeaders: qs("#extraHeaders"),
  tools: qs("#toolsToggle"), stream: qs("#streamToggle"), chatLog: qs("#chatLog"),
  chatInput: qs("#chatInput"), imagePrompt: qs("#imagePrompt"), imageResult: qs("#imageResult"),
  modelList: qs("#modelList"),
};

document.documentElement.style.setProperty("--editor-size", `${state.settings.fontSize}px`);
dom.repo.value = state.settings.lastRepo || "";
dom.folder.value = "(root)";
dom.extraHeaders.value = state.settings.extraHeaders || "{}";

const combos = {
  repo: new Combo({ input: dom.repo, placeholder: "owner/repo", emptyText: "Type owner/repo or pick a repository", onSelect: (item) => openRepo(item.value) }),
  folder: new Combo({ input: dom.folder, placeholder: "(root)", emptyText: "No folders", onSelect: (item) => selectFolder(item.value) }),
  file: new Combo({ input: dom.file, placeholder: "Select a file", emptyText: "No files in this folder", onSelect: (item) => openFile(item.value) }),
};

// ---- Responsive layout ------------------------------------------------------

const mobileQuery = window.matchMedia("(max-width: 900px)");
const isMobile = () => mobileQuery.matches;
const sidebar = qs("#sidebar");
const scrim = qs("#scrim");

function syncScrim() {
  const open = sidebar.classList.contains("mobile-open") || !dom.copilot.classList.contains("hidden");
  scrim.classList.toggle("hidden", !(isMobile() && open));
}
function openSidebar() { sidebar.classList.add("mobile-open"); qs("#filesToggle").setAttribute("aria-expanded", "true"); syncScrim(); }
function closeSidebar() { sidebar.classList.remove("mobile-open"); qs("#filesToggle").setAttribute("aria-expanded", "false"); syncScrim(); }
function closeCopilot() { dom.copilot.classList.add("hidden"); syncScrim(); }

qs("#filesToggle").addEventListener("click", () => {
  sidebar.classList.contains("mobile-open") ? closeSidebar() : openSidebar();
});
qs("#sidebarClose").addEventListener("click", closeSidebar);
scrim.addEventListener("click", () => { closeSidebar(); closeCopilot(); });
mobileQuery.addEventListener("change", syncScrim);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && isMobile()) { closeSidebar(); closeCopilot(); }
});

// ---- GitHub connection ------------------------------------------------------

async function connect(token) {
  state.client = createClient({ token });
  const user = await state.client.getAuthenticatedUser();
  state.secrets = await saveSecrets({ githubToken: token });
  state.workspace = new WorkspaceService({ client: state.client, onChange: () => renderChanges() });
  dom.connect.classList.add("hidden");
  await loadRepos();
  toast(`Connected as ${user.login}`, "ok");
  return user;
}

async function loadRepos() {
  if (!state.client) return;
  try {
    state.repos = await state.client.listRepos();
    combos.repo.setItems(state.repos.map((repo) => ({ value: repo.fullName, label: repo.fullName, meta: repo.private ? "private" : "" })));
    if (!dom.repo.value && state.repos[0]) {
      dom.repo.value = state.repos[0].fullName;
    }
    if (state.settings.lastRepo) await openRepo(state.settings.lastRepo);
  } catch (error) {
    toast(error.message, "error");
  }
}

async function openRepo(fullName) {
  if (!state.client) return;
  const [owner, name] = String(fullName).split("/");
  if (!owner || !name) return;
  try {
    const summary = await state.workspace.openRepo({ owner, name, ref: state.settings.lastBranch, cacheMaxAgeMinutes: state.settings.cacheMaxAgeMinutes });
    state.branch = summary.branch;
    dom.repoName.textContent = summary.fullName;
    dom.branchName.textContent = summary.branch;
    dom.statusRepo.textContent = `${summary.fullName} · ${summary.branch} · ${summary.fileCount} files`;
    dom.folder.value = "(root)";
    dom.file.value = "";
    combos.folder.setItems([
      { value: "", label: "(root)", meta: "repository root" },
      ...listDirectoriesUnder(state.workspace.paths).map((dir) => ({ value: dir, label: dir, meta: `${filesInDirectory(state.workspace.paths, dir).length} files` })),
    ]);
    selectFolder("");
    renderTree();
    await saveSettings({ lastRepo: summary.fullName, lastBranch: summary.branch });
    toast(`Cloned ${summary.fullName} into the browser`, "ok");
  } catch (error) {
    toast(error.message, "error");
  }
}

function selectFolder(folder) {
  dom.folder.value = folder || "(root)";
  const files = filesInDirectory(state.workspace?.paths || [], folder);
  combos.file.setItems(files.map((path) => ({ value: path, label: path.split("/").pop(), meta: path })));
  renderTree(folder);
}

function renderTree(folder = "") {
  const needle = dom.treeSearch.value.trim().toLowerCase();
  const paths = state.workspace?.paths || [];
  const changed = new Set([...state.dirty]);
  dom.tree.innerHTML = "";
  if (!paths.length) {
    dom.tree.append(el("div", { class: "tree-item dir", text: "No files" }));
    return;
  }
  const visible = paths
    .filter((path) => (!folder || path.startsWith(`${folder}/`)) && (!needle || fuzzyScore(needle, path) > 0))
    .slice(0, 400);
  for (const path of visible) {
    const node = el("div", {
      class: `tree-item${changed.has(path) ? " dirty" : ""}`,
      role: "treeitem",
      title: path,
      text: path,
    });
    node.addEventListener("click", () => { if (isMobile()) closeSidebar(); openFile(path); });
    dom.tree.append(node);
  }
}

// ---- Editor -----------------------------------------------------------------

function openFile(path) {
  if (!state.workspace) return;
  const clean = normalizePath(path);
  if (isBinaryPath(clean)) {
    previewFile(clean, "");
    toast("Binary file — preview only", "info");
    return;
  }
  const existing = state.tabs.find((tab) => tab.path === clean);
  if (existing) {
    activateTab(clean);
    return;
  }
  state.workspace.loadFile(clean, { cacheMaxAgeMinutes: state.settings.cacheMaxAgeMinutes }).then((file) => {
    state.tabs.push({ path: clean, content: file.content, sha: file.sha, language: detectLanguage(clean) });
    activateTab(clean);
    dom.file.value = clean.split("/").pop();
  }).catch((error) => toast(error.message, "error"));
}

function activateTab(path) {
  const tab = state.tabs.find((entry) => entry.path === path);
  if (!tab) return;
  state.activePath = path;
  state.dirty.delete(path);
  dom.empty.classList.add("hidden");
  dom.editorArea.classList.remove("hidden");
  dom.code.value = tab.content;
  dom.code.readOnly = false;
  updateEditor();
  updatePreview(tab.content, path);
  renderTabs();
  dom.statusLang.textContent = tab.language;
  dom.statusSave.textContent = "Saved";
}

function renderTabs() {
  dom.tabs.innerHTML = "";
  for (const tab of state.tabs) {
    const node = el("div", {
      class: `tab${tab.path === state.activePath ? " active" : ""}`,
      role: "tab",
      title: tab.path,
    }, [
      el("span", { text: tab.path.split("/").pop() }),
      state.dirty.has(tab.path) ? el("span", { class: "dot" }) : null,
      el("button", { class: "close", text: "×", "aria-label": "Close tab", onclick: (event) => { event.stopPropagation(); closeTab(tab.path); } }),
    ]);
    node.addEventListener("click", () => activateTab(tab.path));
    dom.tabs.append(node);
  }
}

function closeTab(path) {
  state.tabs = state.tabs.filter((tab) => tab.path !== path);
  if (state.activePath === path) {
    const next = state.tabs[state.tabs.length - 1];
    if (next) activateTab(next.path);
    else {
      state.activePath = "";
      dom.empty.classList.remove("hidden");
      dom.editorArea.classList.add("hidden");
    }
  }
  renderTabs();
}

function activeTab() {
  return state.tabs.find((tab) => tab.path === state.activePath) || null;
}

function updateEditor() {
  const tab = activeTab();
  if (!tab) return;
  const text = dom.code.value;
  tab.content = text;
  dom.highlight.innerHTML = highlightToHtml(text, tab.language);
  const lines = text.split("\n").length;
  dom.gutter.textContent = Array.from({ length: lines }, (_, index) => index + 1).join("\n");
  const position = dom.code.selectionStart;
  const before = text.slice(0, position);
  const line = before.split("\n").length;
  const column = position - before.lastIndexOf("\n");
  dom.statusCursor.textContent = `Ln ${line}, Col ${column}`;
}

dom.code.addEventListener("input", () => {
  updateEditor();
  const tab = activeTab();
  if (!tab) return;
  const changed = tab.content !== dom.code.value;
  tab.content = dom.code.value;
  if (changed && !state.dirty.has(tab.path)) {
    state.dirty.add(tab.path);
    dom.statusSave.textContent = "Unsaved";
    renderTabs();
    renderTree(dom.folder.value === "(root)" ? "" : dom.folder.value);
  }
  schedulePreview();
});

const schedulePreview = debounce(() => {
  const tab = activeTab();
  if (tab) updatePreview(tab.content, tab.path);
}, 220);

dom.code.addEventListener("scroll", () => {
  dom.highlight.scrollTop = dom.code.scrollTop;
  dom.highlight.scrollLeft = dom.code.scrollLeft;
  dom.gutter.scrollTop = dom.code.scrollTop;
});

dom.code.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    saveActive();
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const start = dom.code.selectionStart;
    const end = dom.code.selectionEnd;
    dom.code.setRangeText("  ", start, end, "end");
    updateEditor();
  }
});

async function saveActive() {
  const tab = activeTab();
  if (!tab || !state.workspace) return;
  try {
    await state.workspace.stageFile({ path: tab.path, content: tab.content, baseSha: tab.sha });
    state.dirty.delete(tab.path);
    dom.statusSave.textContent = "Staged";
    renderTabs();
    renderChanges();
    renderTree(dom.folder.value === "(root)" ? "" : dom.folder.value);
    toast("Saved locally — commit to publish", "ok");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function renderChanges() {
  if (!state.workspace) return;
  const changes = await state.workspace.listChanges();
  dom.changeCount.textContent = String(changes.length);
  dom.changes.innerHTML = "";
  for (const change of changes) {
    dom.changes.append(el("div", { class: "change-item" }, [
      el("span", { class: "status", text: change.status }),
      el("span", { class: "code", text: change.path, title: change.path }),
      el("button", { text: "×", title: "Unstage", onclick: async () => { await state.workspace.unstage(change.path); renderChanges(); renderTree(); } }),
    ]));
  }
  renderTree();
}

// ---- Preview ----------------------------------------------------------------

function updatePreview(content, path) {
  const language = detectLanguage(path);
  const show = state.settings.previewMode !== "editor";
  dom.preview.classList.toggle("hidden", !show);
  if (!show) return;
  try {
    if (isBinaryPath(path)) {
      previewFile(path, content);
    } else if (isMarkdownPath(path)) {
      dom.preview.innerHTML = renderMarkdown(content);
    } else if (language === "html") {
      dom.preview.innerHTML = "";
      const frame = el("iframe", { sandbox: "", title: "HTML preview" });
      frame.srcdoc = buildPreviewDocument(sanitizeHtml(content.replace(/<script[\s\S]*?<\/script>/gi, "")));
      dom.preview.append(frame);
    } else if (language === "json") {
      const pretty = JSON.stringify(JSON.parse(content), null, 2);
      dom.preview.innerHTML = `<pre>${highlightToHtml(pretty, "json")}</pre>`;
    } else if (language === "table") {
      dom.preview.innerHTML = csvToTable(content);
    } else if (language === "svg") {
      dom.preview.innerHTML = `<img alt="SVG preview" src="data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(content)))}">`;
    } else {
      dom.preview.innerHTML = `<pre>${highlightToHtml(content, language)}</pre>`;
    }
  } catch (error) {
    dom.preview.innerHTML = `<pre>${escapeHtml(content)}</pre>`;
  }
}

function previewFile(path, content) {
  dom.preview.classList.remove("hidden");
  const change = state.workspace;
  change.loadFile(path).then((file) => {
    if (file.binary) {
      const mime = mimeTypeForPath(path);
      dom.preview.innerHTML = `<img alt="${escapeHtml(path)}" src="${dataUrlFromBase64(file.content, mime)}">`;
    } else {
      dom.preview.innerHTML = `<pre>${escapeHtml(file.content)}</pre>`;
    }
  }).catch((error) => toast(error.message, "error"));
}

function csvToTable(text) {
  const rows = text.trim().split(/\r?\n/).slice(0, 200).map((row) => row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));
  if (!rows.length) return "<p>Empty table</p>";
  const body = rows.map((row, index) => `<tr>${row.map((cell) => `<${index === 0 ? "th" : "td"}>${escapeHtml(cell.replace(/^"|"$/g, ""))}</${index === 0 ? "th" : "td"}>`).join("")}</tr>`).join("");
  return `<table>${body}</table>`;
}

// ---- Commit -----------------------------------------------------------------

async function commit() {
  if (!state.workspace) return;
  const message = dom.commitMessage.value.trim();
  if (!message) return toast("Write a commit message first.", "error");
  const changes = await state.workspace.listChanges();
  if (!changes.length) return toast("There are no staged changes.", "info");
  if (state.settings.confirmCommits && !confirm(`Commit ${changes.length} file(s) to ${state.branch}?`)) return;
  try {
    const result = await state.workspace.commit({ message, newBranch: dom.newBranch.value.trim() });
    state.branch = result.branch;
    dom.newBranch.value = "";
    dom.commitMessage.value = "";
    dom.statusSave.textContent = "Committed";
    toast(`Committed ${result.sha.slice(0, 7)} · ${result.files.length} file(s)`, "ok");
    await renderChanges();
  } catch (error) {
    toast(error.message, "error");
  }
}

// ---- AI copilot -------------------------------------------------------------

function provider() {
  return resolveProvider(dom.provider.value, { customProviders: state.settings.customProviders });
}

function apiKeyFor(providerId) {
  return state.secrets.providerKeys?.[providerId] || "";
}

function renderProviders() {
  const providers = [
    ...PROVIDER_PRESETS.filter((preset) => preset.id !== "custom"),
    ...state.settings.customProviders,
  ];
  dom.provider.innerHTML = "";
  for (const item of providers) {
    dom.provider.append(el("option", { value: item.id, text: `${item.name} — ${item.badge || describeAuth(item)}` }));
  }
  if (state.settings.customProviders.length) dom.provider.append(el("option", { value: "custom", text: "Custom endpoint" }));
  dom.provider.value = state.settings.providerId || "pollinations";
  syncProvider();
}

function syncProvider() {
  const active = provider();
  dom.authHint.textContent = `· ${describeAuth(active)}`;
  dom.model.value = state.settings.providerModel || active.defaultModel || "";
  dom.apiKey.value = apiKeyFor(active.id);
  dom.modelList.innerHTML = "";
  for (const model of active.models || []) dom.modelList.append(el("option", { value: model }));
}

async function fetchModelList() {
  const active = provider();
  try {
    const models = await fetchModels({ fetchImpl: fetch, provider: active, apiKey: apiKeyFor(active.id), extraHeaders: extraHeaders() });
    dom.modelList.innerHTML = "";
    for (const model of models) dom.modelList.append(el("option", { value: model }));
    toast(`Loaded ${models.length} models`, "ok");
  } catch (error) {
    toast(error.message, "error");
  }
}

function extraHeaders() {
  const parsed = parseHeaderOverrides(dom.extraHeaders.value);
  if (!parsed.ok) throw new Error(parsed.errors.join(" "));
  return parsed.headers;
}

function appendMessage(role, text) {
  const node = el("div", { class: `msg ${role}` });
  if (role === "assistant") {
    node.innerHTML = renderMarkdown(String(text || ""));
  } else {
    node.textContent = String(text || "");
  }
  dom.chatLog.append(node);
  dom.chatLog.scrollTop = dom.chatLog.scrollHeight;
  return node;
}

async function sendChat() {
  const prompt = dom.chatInput.value.trim();
  if (!prompt) return;
  const active = provider();
  dom.chatInput.value = "";
  appendMessage("user", prompt);
  const thinking = appendMessage("assistant", "…");
  try {
    const secrets = [apiKeyFor(active.id), state.secrets.githubToken].filter(Boolean);
    const messages = [{ role: "system", content: state.settings.systemPrompt }, { role: "user", content: prompt }];
    if (state.settings.includeOpenFile && activeTab()) {
      messages.push({ role: "user", content: `The open file is ${activeTab().path}:\n\`\`\`\n${activeTab().content.slice(0, 12000)}\n\`\`\`` });
    }
    const tools = state.settings.toolsEnabled ? selectToolDefinitions([]) : [];
    const toolContext = {
      listFiles: async ({ path, recursive }) => (recursive ? state.workspace?.paths.filter((item) => !path || item.startsWith(`${path}/`)) : filesInDirectory(state.workspace?.paths || [], path)),
      readFile: async ({ path }) => state.workspace.loadFile(path),
      writeFile: async ({ path, content }) => { await state.workspace.stageFile({ path, content }); renderChanges(); renderTree(); },
      deleteFile: async ({ path }) => { await state.workspace.stageDeletion(path); renderChanges(); renderTree(); },
      searchFiles: async (args) => state.workspace.search(args),
      repoInfo: async () => state.workspace.info(),
    };
    const chatFn = ({ messages: current, tools: currentTools }) => chat({
      fetchImpl: fetch, provider: active, apiKey: apiKeyFor(active.id), model: dom.model.value.trim() || active.defaultModel,
      messages: current, tools: currentTools, stream: state.settings.streamEnabled,
      temperature: state.settings.temperature, maxTokens: state.settings.maxTokens,
      extraHeaders: extraHeaders(), secrets,
      onDelta: (delta) => { thinking.textContent += delta; dom.chatLog.scrollTop = dom.chatLog.scrollHeight; },
    });
    const result = await runAgent({ chatFn, messages, tools, toolContext, onStep: ({ call }) => appendMessage("tool", `tool: ${call.function.name}`) });
    state.lastResponse = result.content;
    thinking.innerHTML = renderMarkdown(result.content || "*(no content)*");
    const blocks = extractCodeBlocks(result.content);
    state.lastCode = blocks.at(-1)?.code || "";
    if (result.truncated) appendMessage("tool", "Stopped after the tool-call budget.");
  } catch (error) {
    thinking.textContent = error.message;
    thinking.classList.add("error");
  }
}

async function generateImageNow() {
  const prompt = dom.imagePrompt.value.trim();
  if (!prompt) return;
  dom.imageResult.textContent = "Generating…";
  try {
    const image = await generateImage({ fetchImpl: fetch, prompt, width: state.settings.imageWidth, height: state.settings.imageHeight, seed: state.settings.imageSeed });
    const img = el("img", { alt: prompt, src: image.dataUrl });
    const save = el("button", { class: "btn primary full", text: "Save as image file", onclick: async () => {
      const name = `generated-${Date.now()}.png`;
      await state.workspace.stageFile({ path: name, content: image.dataUrl });
      renderChanges();
      toast(`Staged ${name}`, "ok");
    } });
    dom.imageResult.innerHTML = "";
    dom.imageResult.append(img, save);
  } catch (error) {
    dom.imageResult.textContent = error.message;
  }
}

// ---- Wiring -----------------------------------------------------------------

qs("#refreshBtn").addEventListener("click", () => state.workspace?.refreshTree().then(() => openRepo(state.workspace.summary().fullName)).catch((error) => toast(error.message, "error")));
qs("#newFileBtn").addEventListener("click", async () => {
  if (!state.workspace) return;
  const path = prompt("New file path (e.g. docs/hello.md)");
  if (!path || !normalizePath(path)) return;
  state.tabs = state.tabs.filter((tab) => tab.path !== normalizePath(path));
  state.tabs.push({ path: normalizePath(path), content: "", sha: null, language: detectLanguage(path) });
  state.dirty.add(normalizePath(path));
  activateTab(normalizePath(path));
  dom.file.value = normalizePath(path).split("/").pop();
});
qs("#commitBtn").addEventListener("click", commit);
qs("#commitTopBtn").addEventListener("click", commit);
qs("#discardBtn").addEventListener("click", async () => {
  if (!state.workspace) return;
  await state.workspace.discardAll();
  state.dirty.clear();
  renderChanges();
  renderTabs();
  toast("Staged changes discarded", "info");
});
dom.treeSearch.addEventListener("input", () => renderTree(dom.folder.value === "(root)" ? "" : dom.folder.value));
qs("#aiToggle").addEventListener("click", () => { dom.copilot.classList.toggle("hidden"); syncScrim(); });
qs("#aiClose").addEventListener("click", closeCopilot);
dom.provider.addEventListener("change", async () => {
  await saveSettings({ providerId: dom.provider.value });
  state.settings = await loadSettings();
  syncProvider();
});
dom.model.addEventListener("change", () => saveSettings({ providerModel: dom.model.value.trim() }));
dom.apiKey.addEventListener("change", async () => {
  await saveSecrets({ providerKeys: { [provider().id]: dom.apiKey.value.trim() } });
  state.secrets = await loadSecrets();
  toast("API key saved in this browser only", "ok");
});
dom.extraHeaders.addEventListener("change", () => saveSettings({ extraHeaders: dom.extraHeaders.value }));
dom.tools.addEventListener("change", () => saveSettings({ toolsEnabled: dom.tools.checked }));
dom.stream.addEventListener("change", () => saveSettings({ streamEnabled: dom.stream.checked }));
qs("#sendBtn").addEventListener("click", sendChat);
dom.chatInput.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") sendChat();
});
qs("#testProviderBtn").addEventListener("click", async () => {
  const active = provider();
  toast("Testing connection…", "info");
  const result = await testProvider({ fetchImpl: fetch, provider: active, apiKey: apiKeyFor(active.id), model: dom.model.value.trim(), extraHeaders: extraHeaders() });
  if (result.ok) {
    dom.modelList.innerHTML = "";
    for (const model of result.models) dom.modelList.append(el("option", { value: model }));
    toast(`Connection OK · ${result.models.length} models · ${result.latencyMs} ms`, "ok");
  } else {
    toast(result.error || "Connection failed", "error");
  }
});
qs("#insertCodeBtn").addEventListener("click", () => {
  if (!state.lastCode) return toast("No code block in the last answer.", "info");
  const tab = activeTab();
  if (!tab) return toast("Open a file first.", "error");
  dom.code.setRangeText(state.lastCode, dom.code.selectionStart, dom.code.selectionEnd, "end");
  updateEditor();
  toast("Inserted code", "ok");
});
qs("#imageBtn").addEventListener("click", generateImageNow);
qs("#connectBtn").addEventListener("click", async () => {
  const token = dom.tokenInput.value.trim();
  if (!token) return;
  qs("#connectError").textContent = "";
  try {
    await connect(token);
  } catch (error) {
    qs("#connectError").textContent = error.message;
  }
});
dom.tokenInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") qs("#connectBtn").click();
});

// ---- Boot -------------------------------------------------------------------

renderProviders();
if (state.secrets.githubToken) {
  connect(state.secrets.githubToken).catch(() => {
    dom.connect.classList.remove("hidden");
    qs("#connectError").textContent = "Your saved token was rejected. Enter a new one.";
  });
} else {
  dom.connect.classList.remove("hidden");
}
renderChanges();
