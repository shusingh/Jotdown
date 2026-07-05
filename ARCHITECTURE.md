# Jotdown: Architecture

Internal technical documentation: how the pieces fit, the JS↔Swift contract, and the gotchas that will bite anyone touching the code. User-facing docs live in `README.md`.

## What this is

Sticky notes for macOS with Obsidian-style live markdown editing: floating borderless note windows (Apple Stickies form factor), where markdown renders in place and only the line(s) under the cursor show raw syntax. The editor core is CodeMirror 6 with a custom live-preview plugin (migrated from a hand-rolled contenteditable engine on 2026-07-05).

## App shell (Swift / AppKit)

- `Sources/main.swift`: entry point; regular activation policy (Dock icon + main menu).
- `Sources/AppDelegate.swift`: menu bar item (🗒), main menu (App / File / Edit / Window), New Note ⌘N, Show All Notes, File → Export Note as Markdown… ⌘E (key note) and Export All Notes… ⇧⌘E (folder picker, first-line-derived file names, deduped), Dock-click reopens all notes, seed welcome note on first launch.
- `Sources/NoteWindowController.swift`: one borderless floating `NSWindow` per note. Closing (red dot) deletes the note, so `requestClose()` first shows an NSAlert sheet for non-empty notes, Save… (NSSavePanel → .md, then delete+close), Delete Note, or Cancel; empty notes close silently. `exportMarkdown()` is also the File-menu export path. (`NoteWindow` subclass overrides `canBecomeKey`/`canBecomeMain`: required or borderless windows refuse keyboard input). Hosts a `WKWebView` loading `note.html`. Handles the JS↔Swift bridge (`WKScriptMessageHandler`, handler name `bridge`), collapse-to-title-bar, window drag driven by JS deltas, frame persistence. Coordinates convert between web top-left and AppKit bottom-left origin. Window level is `.normal` (like Apple Stickies): `.floating` for ALL notes was tried and reverted as intrusive: unfocused notes sat on top of freshly opened windows from other apps. Per-note pinning (📌 in the title bar) raises just that window to `.statusBar`, keeping it above windowed apps on the desktop; `pinned` persists in the note JSON (decoded with `decodeIfPresent`, so pre-pin note files still load). NOTE: pinned notes do NOT appear over other apps' full-screen Spaces, that requires converting notes to non-activating NSPanels, which was implemented and then deliberately rejected (focus-behavior tradeoffs, user preferred desktop-only pinning). Don't re-attempt without discussing.
- `Sources/NoteStore.swift`: persistence. One JSON file per note (text + geometry + color + collapsed) in `~/Library/Application Support/Jotdown/notes/`, plus a plain-markdown mirror in `.../markdown/`. Saves are debounced 0.5s; `saveNow` for create/delete paths. On first launch it migrates the legacy `Application Support/MarkStickies/` folder (the app's pre-rename name) by moving it to `Jotdown/`.

## Bridge protocol (JS → Swift messages)

| type | payload | meaning |
|---|---|---|
| `ready` |, | page loaded; Swift replies by calling `window.loadNote({text, color, collapsed})` |
| `text` | `value: String` | full note text changed (fires on keystroke, debounced on disk) |
| `color` | `value: String` | one of `yellow blue green pink lavender gray` (stored names predate the Linen palette: yellow renders as cream, blue as mist, green as sage, pink as blush, gray as stone) |
| `dragBar` | `dx, dy: Double` | title-bar drag deltas; Swift moves the NSWindow |
| `collapse` |, | toggle collapse to title bar |
| `pin` |, | toggle always-on-top; Swift flips `window.level` between `.normal` and `.statusBar` and persists `note.pinned` |
| `close` |, | request note close; Swift shows the save/delete/cancel prompt (see below) |
| `openURL` | `value: String` | open link in default browser |

## Editor: CodeMirror 6

Two-file split:

- `editor/src/`: the editor source, one module per concern:
  - `editor.js`: entry point; composes the modules and exposes `createEditor` (plus the empty-space click handling and `setDoc`/`appendLine`).
  - `languages.js`: code-block language registry.
  - `widgets.js`: checkbox / bullet / ordered-mark / hr / lang-badge widgets.
  - `live-preview.js`: the decoration engine.
  - `interactions.js`: checkbox clicks, link opens.
  - `autotag.js`: language auto-detection for untagged blocks.
  - `commands.js`: toolbar commands + Quip-style list keys (Tab nesting, empty-item Enter exit).
  - `theme.js`: highlight styles and editor chrome.

  Features (details in the modules' headers):
  - **Live preview** via a `ViewPlugin` building replace/line/widget decorations from the syntax tree. Formatting tokens (`#`, `**`, `*`, `` ` ``, `[..](..)`, `- [ ]`, `-`, `>`, `---`, ``` ``` ```) are hidden EXCEPT on lines touched by the selection while the editor has focus. Blur ⇒ everything renders; click a line ⇒ that line reveals raw markdown. This reproduces the old per-line reveal exactly, but selection/undo/IME are native CM.
  - **Checkboxes** as widget decorations; clicking writes `[x]`/`[ ]` back into the doc.
  - **Links** (both `[t](url)` and bare URLs) as marks with `data-href`; mousedown posts `openURL` over the bridge.
  - **Bullets** replaced with a • widget, and list items (bullet + task) get a hanging indent via a per-line decoration (negative `text-indent` + matching `padding-left`, scaled for nesting) so wrapped lines align under the item text, the checkbox widget needs `text-indent: 0` or the inherited negative indent shifts it inside its inline-block; **`---`** with an hr widget; **blockquote lines** get a left border; **fenced code blocks** get monospace + tinted lines, with rendered fence lines collapsing to slim strips (Obsidian-style) and reappearing when the cursor is on them.
  - **Code-block syntax highlighting** in 30+ languages: Lezer grammars for js/ts, python, css, html, json; stream parsers from `@codemirror/legacy-modes` for swift, shell, go, rust, ruby, sql, yaml, toml, lua, perl, c, cpp, java, kotlin, objc, csharp, scala, dart, r, julia, haskell, erlang, scheme, powershell, dockerfile, diff, nginx, properties, protobuf, groovy, all lazy-loaded. IMPORTANT: legacy-mode `load()` must resolve to `new LanguageSupport(StreamLanguage.define(mode))`, not the bare Language, a bare Language crashes CM's `getCodeParser` (`.support.language` of undefined) on re-parse.
  - **Custom code palette** (`codeHighlight` HighlightStyle): warm darks tuned to read on all six Linen tints; replaces `defaultHighlightStyle` entirely.
  - **Language badges**: the opening fence's info string (```js → "js") renders as a small dimmed badge at the block's top-right (`LangBadgeWidget`, replaces the hidden fence text on the collapsed fence strip).
  - **Auto-indentation** in code blocks via `indentOnInput()` + `indentUnit.of("  ")`: Enter after `{`/`def f():` indents; trigger chars (`}`, `else:`) re-indent the line. Tab/Shift+Tab indent/dedent selections (`indentWithTab`). No full reformat (Prettier-style): deliberately out of scope.
  - **Language auto-detection** (`autoTagCodeBlocks` + `detectLanguage`): CM only picks a grammar from the fence info string, so bare ``` blocks would get no highlighting/indent. When the cursor leaves an untagged non-empty block, conservative content heuristics (python/js/rust/go/swift/sql/html/json/shell/java/cpp) detect the language and write it onto the opening fence, visible, undoable, persisted. Tag a block ```text to opt out. Runs deferred (setTimeout) because dispatching inside an update listener is illegal; `setDoc` triggers one pass manually since `setState` bypasses update listeners.
  - **Toolbar commands** implemented as CM transactions (`applyCmd`): heading cycle H1→H2→H3→off, bold/italic/inline-code wraps (selection-aware, multi-range), task/bullet/quote prefix toggles (line-wise across the selection, same all-have→strip semantics as before), link insert (selects the `url` placeholder), `---` insert, code-block wrap around the selected lines.
  - **Keymaps**: `markdownKeymap` (Enter continues lists/checklists, backspace eats markup), `defaultKeymap`, `historyKeymap` (⌘Z/⇧⌘Z real undo across everything), Escape blurs. A `Prec.highest` Enter binding makes Enter on an EMPTY list item (bullet/task/ordered) delete the marker and exit the list, Quip-style, it must outrank markdownKeymap, which markdown() registers at high precedence and which would otherwise continue the list. Tab/Shift+Tab indent/outdent list items (`indentWithTab`); bullet glyphs cycle • ▪ ◦ by nesting depth (square second, at 13px the disc and hollow circle read alike; glyphs render at 18px for visibility). Ordered markers display Quip-style by depth, 1. → a. → i. → 1. (OrderedMarkWidget; the raw markdown keeps real numbers, only the DISPLAY changes, and unlike other markers this one stays styled on the FOCUSED line too: flipping to the raw '1.' on focus read as a bug). Tab/Shift+Tab on list lines use a custom indentListItem command (Prec.highest): indent targets the parent item's text column (3 cols for '1. ', 2 for '- ') because a fixed 2-space unit is too shallow for ordered lists to parse as nested; a nested ordered item restarts at 1, and outdenting renumbers to sibling+1.
  - Public API: `JotdownEditor.createEditor({parent, doc, onChange, onOpenURL})` → `{getDoc, setDoc, applyCmd, focus, blur, appendLine, view}`.
- `Sources/Resources/note.html`: the shell page: title bar, palette, hover toolbar, colors CSS (all visually unchanged), the bridge glue, and the CM host div. Loads `editor.js` via `<script src>`. Empty-space clicks live INSIDE createEditor (on `scrollDOM`, capture phase), not in note.html, CM stretches its content element to fill the note, so "below the text" must be measured against `coordsAtPos(doc.length).bottom`, never the content element's bounds. Single click below blurs; double click appends a fresh line (the escape hatch from a trailing code block, where Enter just adds code lines); on a blank note any single click starts editing. Click count via `e.detail` (not a dblclick listener) so the first click's blur can't race the second click's focus.

The built bundle `Sources/Resources/editor.js` (~700 KB minified IIFE, global `JotdownEditor`) **is committed**, so `swift build` / `make install` work with no Node installed. Rebuild it with:

```sh
cd editor && npm install && npm run build   # esbuild → ../Sources/Resources/editor.js
```

`editor/.npmrc` pins the public npm registry (the user-level ~/.npmrc points at an internal CodeArtifact mirror that needs auth).

## Tests

`editor/test/parity.mjs`: headless Playwright suite (39 checks) covering the parity checklist plus code-block features (language badges, legacy-mode highlighting, python auto-indent, untagged-block auto-detection, dblclick-below-code-block escape, single-click-edits-blank-note): token concealment, checkbox toggling via bridge text, link → `openURL`, typing → `text` messages, Enter checklist continuation, cross-line undo, toolbar commands (bold wrap, task toggle on/off, heading cycle), palette/collapse messages, double-click-empty-space append. Run with `node test/parity.mjs` (Chromium): it stubs `window.webkit.messageHandlers.bridge`. Also passes under Playwright WebKit (same engine family as WKWebView). `editor/test/screenshot.mjs` renders sample content to PNGs for a visual check.

## Build & packaging

- SwiftPM package (`Package.swift`), macOS 13+, Swift 5.9+. `note.html` **and `editor.js`** ship via the SwiftPM resource bundle (`Bundle.module`); `NoteWindowController` already loads with `allowingReadAccessTo:` the containing directory, so the `<script src="editor.js">` reference just works.
- `Makefile`: `make install` = release build → assemble `.app` (using top-level `Info.plist` + `AppIcon.icns`) → ad-hoc codesign → copy to `/Applications` → launch. Also `bundle`, `run`, `clean`.
- `AppIcon.icns` generated from `editor/icon/icon.svg` (sticky note with folded corner + M↓ markdown glyph) via `node editor/icon/build-icns.mjs` (Playwright renders the SVG at all iconset sizes, `iconutil` assembles the icns). Edit the SVG and re-run to change the icon.
- `README.md`, `LICENSE` (MIT), `.gitignore` (now ignores `node_modules/`) in place. Still no git repo initialized.

## What CM6 provides vs the old hand-rolled editor

- Real cross-line partial selection (mid-line 2 to mid-line 5 works).
- Native, reliable undo/redo across splits/merges/deletes (was the worst defect).
- Syntax highlighting inside fenced code blocks (30+ languages, custom palette, language badges, auto-indent).
- Proper IME composition, drag-and-drop text, standard macOS editing keys.
- Real markdown parser (Lezer): nested constructs render correctly.

## Behavior notes / deliberate differences

- Reveal granularity is per-selection-line (all lines the selection touches show raw syntax), same spirit as before; on blur everything renders.
- The old editor showed edited lines in monospace; CM shows the active line with the same background highlight but keeps proportional font except in code blocks. Cosmetic choice; easy to change via the `.cm-activeLine` theme rule if raw-line monospace is wanted back.
- Old line-granular selection semantics (Shift+↑ selecting whole lines) are replaced by standard character-precise selection, strictly more capable.

## Backlog (ideas, not committed)

- Initialize a git repo (still not done; everything is ready for it).
- Preference to run as menu-bar-only accessory app (no Dock icon) vs regular app.
- Login item helper ("Start at login" toggle).
- Note search / quick-open across notes.
- `make install` refresh of Finder icon cache (icon may show generic briefly after reinstall, cosmetic).
- The old HTML mock at `~/stickies-mock/index.html` is now obsolete (the app is canonical); delete or ignore it.

## File map

```
Jotdown/
├── Package.swift               # SwiftPM manifest (macOS 13+, resources: note.html + editor.js)
├── Info.plist                  # bundle plist used by make bundle
├── AppIcon.icns                # generated app icon
├── Makefile                    # build / bundle / install / run / clean
├── README.md · LICENSE · ARCHITECTURE.md (this file) · .gitignore
├── CONTRIBUTING.md · CODING_STANDARDS.md   # contributor docs
├── editor/                     # Node build for the editor bundle (not part of swift build)
│   ├── package.json            # deps pinned exact; npm run build → esbuild bundle
│   ├── .npmrc                  # public npm registry (bypasses internal mirror)
│   ├── src/                    # editor source, one module per concern
│   │   ├── editor.js           # entry point (createEditor)
│   │   ├── languages.js · widgets.js · live-preview.js · interactions.js
│   │   └── autotag.js · commands.js · theme.js
│   ├── icon/
│   │   ├── icon.svg            # app icon source (sticky + M↓)
│   │   └── build-icns.mjs      # SVG → AppIcon.icns generator
│   └── test/
│       ├── parity.mjs          # 39-check headless parity suite (Playwright)
│       └── screenshot.mjs      # renders sample note to PNGs
└── Sources/
    ├── main.swift              # NSApplication bootstrap (.regular policy)
    ├── AppDelegate.swift       # menus, status item, note lifecycle
    ├── NoteWindowController.swift  # borderless window + WKWebView + bridge
    ├── NoteStore.swift         # JSON persistence + markdown mirror
    └── Resources/
        ├── note.html           # shell page: bar/toolbar/palette + bridge + CM host
        └── editor.js           # BUILT ARTIFACT (committed): do not edit by hand
```
