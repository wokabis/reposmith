# Privacy

RepoSmith has no backend. The extension runs entirely in your browser.

- **GitHub token** and **AI provider keys** are stored in `chrome.storage.local` inside your browser profile. They are not synced and are never included in exported settings.
- **Repository trees and file contents** you open are cached in IndexedDB. Staged edits stay there until you commit or discard them.
- Network requests go only to `api.github.com` and to the AI providers you configure. There is no analytics, error reporting or telemetry.
- **Delete data** from Settings → Data, or remove the extension.

See the full policy at https://wokabis.github.io/reposmith/privacy.html.
