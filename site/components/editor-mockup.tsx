const TREE = [
  "▾ docs",
  "guides.md",
  "index.md",
  "release.md",
  "▾ src",
  "editor.js",
  "github.js",
  "providers.js",
];

const ACTIVE = "guides.md";

const KEY = "text-[#d38aea]";
const STR = "text-[#9ecb7f]";
const COM = "text-[#6b7a8c]";
const FN = "text-[#e6c07b]";
const NUM = "text-[#e8a06a]";

export function EditorMockup() {
  return (
    <div
      aria-label="RepoSmith editor preview"
      className="mt-[52px] overflow-hidden rounded-[14px] border border-line bg-[#0d1117] shadow-[0_40px_100px_rgba(0,0,0,0.55)]"
    >
      <div className="flex items-center gap-2 border-b border-line bg-[#11161d] px-3.5 py-2.5 text-xs text-muted">
        <span className="h-2.5 w-2.5 rounded-full bg-[#f87171]" />
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
        <span className="h-2.5 w-2.5 rounded-full bg-ok" />
        <span className="ml-2.5">reposmith / docs — main</span>
      </div>

      <div className="grid min-h-0 grid-cols-1 tight:min-h-[330px] doc:grid-cols-[180px_1fr_230px]">
        <div className="hidden border-r border-line bg-[#0f141a] p-3 font-mono text-[11.5px] text-muted doc:block">
          {TREE.map((entry) => (
            <div
              key={entry}
              className={
                entry === ACTIVE
                  ? "truncate rounded bg-accent/14 px-1.5 py-[3px] text-accent"
                  : "truncate rounded px-1.5 py-[3px]"
              }
            >
              {entry}
            </div>
          ))}
        </div>

        <div className="overflow-x-auto p-3 font-mono text-[10.5px] leading-[1.7] whitespace-pre text-[#c9d4e2] doc:p-4 doc:text-xs">
          <span className={COM}># Guides</span>
          {"\n\n"}
          <span className={KEY}>Repository</span> edits are <span className={STR}>staged locally</span>
          {"\n"}and committed with one atomic Git Data request.
          {"\n\n"}
          <span className={FN}>openRepo</span>(<span className={NUM}>{"'wokabis/demo'"}</span>)
          {"\n"}  .<span className={FN}>then</span>(<span className={KEY}>async</span> (tree) =&gt; {"{"}
          {"\n"}    <span className={KEY}>await</span> <span className={FN}>loadFile</span>(
          <span className={STR}>{"'README.md'"}</span>);
          {"\n"}  {"}"});
          {"\n\n"}
          <span className={COM}>{"// WYSIWYG Markdown + live preview"}</span>
        </div>

        <div className="hidden border-l border-line bg-[#0f141a] p-3 font-mono text-[11.5px] text-muted doc:block">
          <div className="truncate rounded px-1.5 py-[3px] text-accent">✦ Copilot</div>
          <div className="truncate rounded px-1.5 py-[3px]">Pollinations</div>
          <div className="truncate rounded px-1.5 py-[3px]">model: openai</div>
          <div className="mt-2.5 truncate rounded px-1.5 py-[3px] text-ink">
            Summarise this README and suggest three improvements.
          </div>
          <div className="mt-2 truncate rounded px-1.5 py-[3px] text-ok">↳ 3 suggestions</div>
          <div className="truncate rounded px-1.5 py-[3px]">1. Add a quick start</div>
          <div className="truncate rounded px-1.5 py-[3px]">2. Explain permissions</div>
          <div className="truncate rounded px-1.5 py-[3px]">3. Link the privacy policy</div>
        </div>
      </div>
    </div>
  );
}
