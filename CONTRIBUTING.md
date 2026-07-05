# Contributing to Jotdown

Thanks for wanting to help! Jotdown is a small, focused codebase and we'd
like to keep it that way, small enough to read in an afternoon, polished
enough to be a pleasure to work in.

## Getting started

```sh
git clone <this-repo>
cd Jotdown
make install        # build + install Jotdown.app to /Applications and launch
```

Requirements: macOS 13+, Swift 5.9+ (Xcode Command Line Tools are enough).

If you're touching the **editor** (anything under `editor/src/`), you also
need Node 20+:

```sh
cd editor
npm install          # once
npm run build        # rebuilds Sources/Resources/editor.js (committed artifact)
npx playwright install chromium webkit   # once, for the test suite
node test/parity.mjs # the parity suite, must pass
```

## Reading order

1. `README.md`: what the app does, from the user's side.
2. `ARCHITECTURE.md`: how the pieces fit: the Swift shell, the JS↔Swift
   bridge protocol, the live-preview engine, and the recorded gotchas.
   **Read this before changing editor or window behavior**: several
   non-obvious traps are documented there so you don't rediscover them.
3. `CODING_STANDARDS.md`: the conventions this codebase follows.

## Project layout

```
Sources/            Swift app shell (windows, menus, persistence, bridge)
Sources/Resources/  note.html (host page) + editor.js (BUILT, do not edit)
editor/src/         editor source (CodeMirror 6): one module per concern
editor/test/        headless Playwright parity suite + screenshot helper
editor/icon/        app icon source (SVG) + icns generator
```

## Making a change

1. **Editor behavior** → change `editor/src/*`, run `npm run build`, extend
   `test/parity.mjs` with a check for the new behavior, run the suite in
   both Chromium and WebKit (swap the import; see ARCHITECTURE.md § Tests).
   Commit the rebuilt `Sources/Resources/editor.js` together with the source.
2. **App shell behavior** → change `Sources/*.swift`, `make install`, and
   exercise the affected flow by hand (window behavior can't be covered by
   the headless suite).
3. **Both** → do both; explain the interplay in your PR.

## Pull request expectations

- The parity suite passes (`node test/parity.mjs`).
- New behavior has a test; fixed bugs have a regression test.
- `README.md` / `ARCHITECTURE.md` updated if behavior or internals changed.
- The app builds and runs with `make install` on a clean checkout.
- Keep PRs focused, one feature or fix per PR.

## Design principles (the short version)

- **Stickies' form factor, Obsidian's editing.** Features should keep the
  app frictionless: no vaults, no settings sprawl, no permission prompts.
- **Notes are plain markdown.** Display can be fancy; storage stays portable.
- **Polite by default.** Notes layer normally with other windows; anything
  attention-demanding (like pinning) must be opt-in, per note.
