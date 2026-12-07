import { loadSecrets } from "../lib/storage.js";

const status = document.querySelector("#status");
const secrets = await loadSecrets();
status.textContent = secrets.githubToken
  ? "GitHub connected. Open the studio to edit a repository."
  : "Add a GitHub token in Settings to start editing.";

document.querySelector("#open").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/editor/editor.html") });
});
