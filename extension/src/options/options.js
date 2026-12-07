import { loadSettings, loadSecrets, saveSettings, saveSecrets, clearSecrets, maskSecret, exportConfig, importConfig, estimateStorage } from "../lib/storage.js";
import { PROVIDER_PRESETS } from "../lib/providers.js";
import { clearWorkspaceCache } from "../lib/workspace.js";
import { toast, qs } from "../lib/ui.js";

const settings = await loadSettings();
const secrets = await loadSecrets();
qs("#token").value = secrets.githubToken;
qs("#tokenState").textContent = secrets.githubToken ? `Saved: ${maskSecret(secrets.githubToken)}` : "No token saved";
qs("#customProviders").value = JSON.stringify(settings.customProviders, null, 2);
qs("#theme").checked = settings.theme === "light";
qs("#wrap").checked = settings.wordWrap;
qs("#fontSize").value = settings.fontSize;

const keysHost = qs("#providerKeys");
for (const preset of PROVIDER_PRESETS.filter((item) => item.id !== "custom")) {
  const field = document.createElement("div");
  field.className = "field";
  field.innerHTML = `<label for="key-${preset.id}">${preset.name} <span class="hint">${preset.auth}</span></label>`;
  const input = document.createElement("input");
  input.className = "input";
  input.type = "password";
  input.id = `key-${preset.id}`;
  input.value = secrets.providerKeys?.[preset.id] || "";
  input.placeholder = "Optional";
  field.append(input);
  keysHost.append(field);
}

qs("#saveToken").addEventListener("click", async () => {
  await saveSecrets({ githubToken: qs("#token").value.trim() });
  toast("GitHub token saved", "ok");
});
qs("#clearToken").addEventListener("click", async () => {
  await saveSecrets({ githubToken: "" });
  qs("#token").value = "";
  toast("GitHub token removed", "info");
});
qs("#saveProviders").addEventListener("click", async () => {
  const patch = {};
  for (const preset of PROVIDER_PRESETS) {
    const input = qs(`#key-${preset.id}`);
    if (input) patch[preset.id] = input.value.trim();
  }
  await saveSecrets({ providerKeys: patch });
  try {
    const parsed = JSON.parse(qs("#customProviders").value || "[]");
    await saveSettings({ customProviders: parsed });
    toast("Providers saved", "ok");
  } catch {
    toast("Custom providers must be a JSON array", "error");
  }
});
qs("#saveEditor").addEventListener("click", async () => {
  await saveSettings({ theme: qs("#theme").checked ? "light" : "dark", wordWrap: qs("#wrap").checked, fontSize: Number(qs("#fontSize").value) });
  toast("Editor settings saved", "ok");
});
qs("#export").addEventListener("click", () => {
  const blob = new Blob([exportConfig(settings)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "reposmith-settings.json";
  anchor.click();
  URL.revokeObjectURL(url);
});
qs("#import").addEventListener("click", () => qs("#importFile").click());
qs("#importFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const result = importConfig(await file.text());
  if (!result.ok) return toast(result.error, "error");
  await saveSettings(result.settings);
  toast("Settings imported", "ok");
});
qs("#clearCache").addEventListener("click", async () => {
  await clearWorkspaceCache();
  toast("Repository cache cleared", "ok");
});
qs("#clearAll").addEventListener("click", async () => {
  if (!confirm("Remove the token, all provider keys and cached repositories?")) return;
  await clearSecrets();
  await clearWorkspaceCache();
  toast("All data cleared", "ok");
});
const usage = await estimateStorage();
qs("#usage").textContent = usage.usage ? `${(usage.usage / 1024 / 1024).toFixed(1)} MB` : "empty";
