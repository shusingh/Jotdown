// Language auto-detection for untagged code blocks.
//
// CodeMirror picks a code-block grammar from the fence's info string only, so
// a bare ``` block gets no highlighting or indent logic. When the cursor
// leaves an untagged, non-empty block, we detect the language from its
// content and write it onto the opening fence, visible, undoable, and
// persisted with the note. Tag a block ```text to opt out.
//
// Heuristics are deliberately conservative: no tag beats a wrong tag.

import {EditorView} from "@codemirror/view";
import {syntaxTree} from "@codemirror/language";

export function detectLanguage(code) {
  const has = (re) => re.test(code);
  if (has(/^\s*#include\s*[<"]/m)) return "cpp";
  if (has(/^\s*(def|class)\s+\w+.*:\s*$/m) ||
      (has(/^\s*(from\s+[\w.]+\s+)?import\s+[\w.,\s*]+$/m) && !has(/[;{]/))) return "python";
  if ((has(/\bfn\s+\w+\s*\(/) && has(/\blet\s+(mut\s+)?\w+/)) || has(/^\s*use\s+\w+::/m)) return "rust";
  if (has(/\bfunc\s+\w+\s*\(/) && (has(/:=/) || has(/^\s*package\s+\w+$/m))) return "go";
  if (has(/\bfunc\s+\w+\s*\(/) && has(/\b(guard|var\s+\w+\s*:|->\s*\w+\s*\{)/)) return "swift";
  if (has(/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(TABLE|INDEX|VIEW))\b/im)) return "sql";
  if (has(/^\s*<\/?[a-zA-Z][^>]*>/m)) return "html";
  if (/^\s*[\[{]/.test(code) && has(/"[^"]*"\s*:/) && !has(/^\s*(const|let|var|function)\b/m)) return "json";
  if (has(/^#!\s*\/.*\b(ba|z)?sh\b/m) ||
      (has(/^\s*(echo|export|cd|sudo|curl|grep)\s+\S/m) && !has(/[{};]/))) return "shell";
  if (has(/\b(const|let|var)\s+\w+\s*=/) || has(/=>/) ||
      has(/\bfunction\s+\w*\s*\(/) || has(/\bconsole\.\w+\(/)) return "js";
  if (has(/^\s*(public|private|protected)\s+(static\s+)?\w+[\w<>\[\]]*\s+\w+\s*\(/m)) return "java";
  return null;
}

/** Detect and tag the first untagged fenced block the cursor is not inside. */
export function autoTagCodeBlocks(view) {
  const {state} = view;
  const sel = state.selection.main;
  let target = null;
  syntaxTree(state).iterate({
    enter: (node) => {
      if (target || node.name !== "FencedCode") return;
      const inside = view.hasFocus && sel.from >= node.from && sel.to <= node.to;
      if (inside) return;
      const open = state.doc.lineAt(node.from);
      const m = open.text.match(/^(\s*(?:```|~~~))\s*$/);
      if (!m) return; // already tagged (or ```text opt-out)
      const close = state.doc.lineAt(node.to);
      const body = state.doc.sliceString(
        open.to + 1, /^\s*(```|~~~)/.test(close.text) ? close.from : node.to
      );
      if (!body.trim()) return;
      const lang = detectLanguage(body);
      if (lang) target = {pos: open.from + m[1].length, lang};
    },
  });
  if (target) {
    view.dispatch({
      changes: {from: target.pos, insert: target.lang},
      userEvent: "input.autotag",
    });
  }
}

export const autoTagger = EditorView.updateListener.of((update) => {
  if (update.docChanged || update.selectionSet || update.focusChanged) {
    // Dispatching inside an update callback is illegal; defer a tick.
    setTimeout(() => autoTagCodeBlocks(update.view), 0);
  }
});
