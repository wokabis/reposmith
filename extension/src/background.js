/* RepoSmith background service worker / event page. */
const api = globalThis.chrome || globalThis.browser;

function openEditor() {
  const url = api.runtime.getURL("src/editor/editor.html");
  try {
    api.tabs.create({ url });
  } catch {
    globalThis.open?.(url);
  }
}

api.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") openEditor();
});

api.runtime.onMessage.addListener((message) => {
  if (message?.type === "open-editor") openEditor();
});
