import {
  loadSettings, loadSecrets, saveSettings, saveSecrets, clearSecrets,
  maskSecret, exportConfig, importConfig, estimateStorage,
} from "../lib/storage.js";
import { PROVIDER_PRESETS, describeAuth } from "../lib/providers.js";
import { clearWorkspaceCache } from "../lib/workspace.js";
import { createButton, busy } from "../ui/button.js";
import { createCheckbox, createInput } from "../ui/field.js";
import { h, qs, clear } from "../ui/dom.js";
import { toast, toastError } from "../ui/toast.js";
import { confirmDialog } from "../ui/dialog.js";
import type { Theme, Density, PreviewMode } from "../types.js";

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

let settings = await loadSettings();
applyTheme(settings.theme);
const secrets = await loadSecrets();

const tokenInput = qs<HTMLInputElement>("#token");
const tokenState = qs<HTMLElement>("#tokenState");
tokenInput.value = secrets.githubToken;
tokenState.textContent = secrets.githubToken ? `Saved: ${maskSecret(secrets.githubToken)}` : "No token saved";

qs<HTMLTextAreaElement>("#customProviders").value = JSON.stringify(settings.customProviders, null, 2);
qs<HTMLSelectElement>("#themeSelect").value = settings.theme;
qs<HTMLSelectElement>("#densitySelect").value = settings.density;
qs<HTMLSelectElement>("#previewSelect").value = settings.previewMode;
qs<HTMLInputElement>("#fontSize").value = String(settings.fontSize);
qs<HTMLInputElement>("#tabSize").value = String(settings.tabSize);
qs<HTMLInputElement>("#cacheAge").value = String(settings.cacheMaxAgeMinutes);

// Provider key fields
const keysHost = qs<HTMLElement>("#providerKeys");
for (const preset of PROVIDER_PRESETS.filter((item) => item.id !== "custom")) {
  const input = createInput({
    id: `key-${preset.id}`, type: "password", placeholder: "Optional",
  });
  input.value = secrets.providerKeys[preset.id] ?? "";
  const label = h("label", { class: "rs-label", attrs: { for: `key-${preset.id}` } },
    preset.name,
    h("span", { class: "rs-label__optional", text: `· ${describeAuth(preset)}` }),
    preset.badge ? h("span", { class: "rs-badge", text: preset.badge }) : null,
  );
  keysHost.append(h("div", { class: "rs-provider-key" }, label, input));
}

const wordWrapCheck = createCheckbox({ label: "Word wrap", checked: settings.wordWrap });
qs("#wrapMount").append(wordWrapCheck);
const autoCloseCheck = createCheckbox({ label: "Auto-close brackets", checked: settings.autoCloseBrackets });
qs("#autoCloseMount").append(autoCloseCheck);
const wysiwygCheck = createCheckbox({ label: "Rich-text Markdown by default", checked: settings.wysiwygDefault });
qs("#wysiwygMount").append(wysiwygCheck);
const confirmCheck = createCheckbox({ label: "Confirm before committing", checked: settings.confirmCommits });
qs("#confirmCommitsMount").append(confirmCheck);

function checkboxValue(root: HTMLElement): boolean {
  return root.querySelector<HTMLInputElement>("input[type='checkbox']")?.checked ?? false;
}

// ---- Actions ---------------------------------------------------------------

const saveTokenBtn = createButton({
  label: "Save token", variant: "primary", icon: "save",
  onClick: async () => {
    await busy(saveTokenBtn, async () => {
      const saved = await saveSecrets({ githubToken: tokenInput.value.trim() });
      tokenState.textContent = saved.githubToken ? `Saved: ${maskSecret(saved.githubToken)}` : "No token saved";
      toast("GitHub token saved", "success");
    }, "Saving…");
  },
});
qs("#saveTokenMount").append(saveTokenBtn);

qs("#clearTokenMount").append(createButton({
  label: "Remove", variant: "ghost", icon: "trash",
  onClick: async () => {
    await saveSecrets({ githubToken: "" });
    tokenInput.value = "";
    tokenState.textContent = "No token saved";
    toast("GitHub token removed", "info");
  },
}));

const saveProvidersBtn = createButton({
  label: "Save providers", variant: "primary", icon: "save",
  onClick: async () => {
    const patch: Record<string, string> = {};
    for (const preset of PROVIDER_PRESETS) {
      const input = document.getElementById(`key-${preset.id}`) as HTMLInputElement | null;
      if (input) patch[preset.id] = input.value.trim();
    }
    try {
      const parsed = JSON.parse(qs<HTMLTextAreaElement>("#customProviders").value || "[]") as unknown;
      if (!Array.isArray(parsed)) throw new Error("Custom providers must be a JSON array.");
      await saveSecrets({ providerKeys: patch });
      settings = await saveSettings({ customProviders: parsed as never });
      toast("Providers saved", "success");
    } catch (error) {
      toastError(error instanceof Error ? error : new Error("Custom providers must be a JSON array."));
    }
  },
});
qs("#saveProvidersMount").append(saveProvidersBtn);

qs("#saveEditorMount").append(createButton({
  label: "Save editor settings", variant: "primary", icon: "save",
  onClick: async () => {
    const theme = qs<HTMLSelectElement>("#themeSelect").value as Theme;
    const density = qs<HTMLSelectElement>("#densitySelect").value as Density;
    const previewMode = qs<HTMLSelectElement>("#previewSelect").value as PreviewMode;
    settings = await saveSettings({
      theme, density, previewMode,
      fontSize: Number(qs<HTMLInputElement>("#fontSize").value),
      tabSize: Number(qs<HTMLInputElement>("#tabSize").value),
      cacheMaxAgeMinutes: Number(qs<HTMLInputElement>("#cacheAge").value),
      wordWrap: checkboxValue(wordWrapCheck),
      autoCloseBrackets: checkboxValue(autoCloseCheck),
      wysiwygDefault: checkboxValue(wysiwygCheck),
      confirmCommits: checkboxValue(confirmCheck),
    });
    applyTheme(settings.theme);
    qs("#editorSavedHint").textContent = "Saved — reopen the editor to see the change.";
    toast("Editor settings saved", "success");
  },
}));

qs("#exportMount").append(createButton({
  label: "Export settings (no secrets)", icon: "download",
  onClick: () => {
    const blob = new Blob([exportConfig(settings)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = h("a", { attrs: { href: url, download: "reposmith-settings.json" } });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
}));

const importFile = qs<HTMLInputElement>("#importFile");
qs("#importMount").append(createButton({
  label: "Import settings", icon: "upload",
  onClick: () => importFile.click(),
}));
importFile.addEventListener("change", () => {
  void (async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    const result = importConfig(await file.text());
    if (!result.ok) { toast(result.error, "error"); return; }
    settings = await saveSettings(result.settings);
    applyTheme(settings.theme);
    toast("Settings imported — reload this page to see all values.", "success");
  })();
});

qs("#clearCacheMount").append(createButton({
  label: "Clear repository cache", icon: "refresh",
  onClick: async () => {
    await clearWorkspaceCache();
    toast("Repository cache cleared", "success");
    await refreshUsage();
  },
}));

qs("#clearAllMount").append(createButton({
  label: "Clear all extension data", variant: "danger", icon: "trash",
  onClick: async () => {
    const ok = await confirmDialog({
      title: "Clear all extension data?",
      message: "Remove the GitHub token, all provider keys and every cached repository from this browser profile. This cannot be undone.",
      confirmLabel: "Clear everything", danger: true,
    });
    if (!ok) return;
    await clearSecrets();
    await clearWorkspaceCache();
    tokenInput.value = "";
    tokenState.textContent = "No token saved";
    clear(keysHost);
    toast("All data cleared", "success");
  },
}));

async function refreshUsage(): Promise<void> {
  const usage = await estimateStorage();
  qs("#usage").textContent = usage.usage ? `${(usage.usage / 1024 / 1024).toFixed(1)} MB` : "empty";
}
await refreshUsage();
