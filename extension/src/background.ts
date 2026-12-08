/**
 * RepoSmith background service worker (Chrome) / event page (Firefox).
 * Opens the editor on install and in response to the popup's message.
 */
import { extensionApi, runtimeUrl, openTab } from "./lib/chrome.js";

const api = extensionApi();

function openEditor(): void {
  openTab(runtimeUrl("src/editor/editor.html"));
}

api?.runtime?.onInstalled?.addListener?.((details) => {
  if (details.reason === "install") openEditor();
});

api?.runtime?.onMessage?.addListener?.((message) => {
  const typed = message as { type?: string } | null;
  if (typed?.type === "open-editor") openEditor();
  return undefined;
});
