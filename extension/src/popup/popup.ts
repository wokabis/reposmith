import { loadSecrets, loadSettings } from "../lib/storage.js";
import { runtimeUrl, openTab } from "../lib/chrome.js";
import { createButton } from "../ui/button.js";
import { qs } from "../ui/dom.js";

function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = theme === "light" || theme === "system" ? theme : "dark";
}

const settings = await loadSettings();
applyTheme(settings.theme);

const status = qs<HTMLParagraphElement>("#status");
const secrets = await loadSecrets();
status.textContent = secrets.githubToken
  ? "GitHub connected. Open the studio to edit a repository."
  : "Add a GitHub token in Settings to start editing.";

const openBtn = createButton({
  label: "Open editor", variant: "primary", icon: "code",
  onClick: () => openTab(runtimeUrl("src/editor/editor.html")),
});
openBtn.style.width = "100%";
qs("#openMount").append(openBtn);

const settingsBtn = createButton({
  label: "Settings", icon: "gear",
  onClick: () => openTab(runtimeUrl("src/options/options.html")),
});
settingsBtn.style.width = "100%";
qs("#settingsMount").append(settingsBtn);

const docsBtn = createButton({
  label: "Documentation", variant: "ghost", icon: "external",
  onClick: () => openTab("https://wokabis.github.io/reposmith/docs.html"),
});
docsBtn.style.width = "100%";
qs("#docsMount").append(docsBtn);
