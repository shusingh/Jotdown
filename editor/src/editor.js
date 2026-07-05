// Jotdown editor core: CodeMirror 6 with Obsidian-style live preview.
// Built by esbuild into Sources/Resources/editor.js (IIFE, global JotdownEditor).
//
// This is the entry point: it composes the modules and exposes createEditor,
// the single API the host page (note.html) uses. The interesting logic lives
// in the sibling modules:
//
//   languages.js     : code-block language registry (lazy-loaded)
//   widgets.js       : checkbox / bullet / ordered-mark / hr / badge widgets
//   live-preview.js  : the decoration engine (hide tokens except on selection)
//   interactions.js  : checkbox clicks, link opens
//   autotag.js       : language auto-detection for untagged code blocks
//   commands.js      : toolbar commands + Quip-style list keys
//   theme.js         : highlight styles and editor chrome

import {EditorState, EditorSelection, Prec} from "@codemirror/state";
import {EditorView, keymap, drawSelection, highlightActiveLine, dropCursor} from "@codemirror/view";
import {defaultKeymap, history, historyKeymap, indentWithTab} from "@codemirror/commands";
import {syntaxHighlighting, ensureSyntaxTree, indentOnInput, indentUnit} from "@codemirror/language";
import {markdown, markdownLanguage, markdownKeymap} from "@codemirror/lang-markdown";

import {codeLanguages} from "./languages.js";
import {livePreview} from "./live-preview.js";
import {interactionHandlers} from "./interactions.js";
import {autoTagger, autoTagCodeBlocks} from "./autotag.js";
import {indentListItem, exitEmptyListItem, applyCmd} from "./commands.js";
import {mdHighlight, codeHighlight, theme} from "./theme.js";

/**
 * Create a Jotdown editor inside `parent`.
 *
 * @param {Object}   options
 * @param {Element}  options.parent    Host element; the editor fills it.
 * @param {string}   [options.doc]     Initial markdown text.
 * @param {Function} [options.onChange]  Called with the full document text
 *                                       after every change (the host debounces
 *                                       persistence).
 * @param {Function} [options.onOpenURL] Called with an href when a rendered
 *                                       link is clicked.
 * @returns {{view, getDoc, setDoc, applyCmd, focus, blur, appendLine}}
 */
export function createEditor({parent, doc = "", onChange, onOpenURL}) {
  let view;

  const extensions = [
    history(),
    drawSelection(),
    dropCursor(),
    highlightActiveLine(),
    markdown({base: markdownLanguage, codeLanguages}),
    syntaxHighlighting(mdHighlight),
    syntaxHighlighting(codeHighlight),
    // Auto-indent inside code blocks: new lines follow the language's indent
    // context; trigger characters (}, else:, …) re-indent the line.
    indentOnInput(),
    indentUnit.of("  "),
    livePreview,
    autoTagger,
    interactionHandlers(onOpenURL || (() => {})),
    // Quip-style list keys. Prec.highest because markdown() registers its own
    // keymap at high precedence (Enter = continue list) and would win.
    Prec.highest(keymap.of([
      {key: "Tab", run: (v) => indentListItem(v, 1)},
      {key: "Shift-Tab", run: (v) => indentListItem(v, -1)},
      {key: "Enter", run: exitEmptyListItem},
    ])),
    keymap.of([
      {key: "Escape", run: (v) => { v.contentDOM.blur(); return true; }},
      ...markdownKeymap, // Enter continues lists/tasks, Backspace eats markup
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab,
    ]),
    theme,
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged && onChange) onChange(update.state.doc.toString());
    }),
  ];

  view = new EditorView({
    parent,
    state: EditorState.create({doc, extensions}),
  });

  /** Put the cursor on a blank final line, creating one if needed. */
  const appendLine = () => {
    const d = view.state.doc;
    const lastLine = d.line(d.lines);
    if (/^\s*$/.test(lastLine.text)) {
      view.dispatch({selection: EditorSelection.cursor(lastLine.to)});
    } else {
      view.dispatch({
        changes: {from: d.length, insert: "\n"},
        selection: EditorSelection.cursor(d.length + 1),
      });
    }
    view.focus();
  };

  // Clicks in the empty area below the last line. CM stretches its content
  // element to fill the note, so "below the text" must be measured against
  // the last line's bottom (coordsAtPos), NOT the content element's bounds.
  //
  //   single click  → leave edit mode (render everything)
  //   double click  → append a fresh line (the escape hatch from a trailing
  //                   code block, where Enter only adds code lines)
  //   blank note    → any click starts editing
  //
  // Click count via e.detail (not a dblclick listener) so the first click's
  // blur can't race the second click's focus. Capture phase + stopPropagation
  // keep CM's own mousedown from word-selecting the last line.
  view.scrollDOM.addEventListener("mousedown", (e) => {
    const last = view.coordsAtPos(view.state.doc.length);
    const below = !last || e.clientY > last.bottom;
    if (!below) return;
    e.preventDefault();
    e.stopPropagation();
    const blank = !view.state.doc.toString().trim();
    if (blank) {
      view.dispatch({selection: EditorSelection.cursor(view.state.doc.length)});
      view.focus();
    } else if (e.detail >= 2) {
      appendLine();
    } else {
      view.contentDOM.blur();
    }
  }, true);

  return {
    view,
    getDoc: () => view.state.doc.toString(),
    setDoc: (text) => {
      view.setState(EditorState.create({doc: text, extensions}));
      // setState bypasses update listeners, run the auto-tagger once the
      // syntax tree for the fresh doc is available.
      setTimeout(() => {
        ensureSyntaxTree(view.state, view.state.doc.length, 200);
        autoTagCodeBlocks(view);
      }, 50);
    },
    applyCmd: (cmd) => applyCmd(view, cmd),
    focus: () => view.focus(),
    blur: () => view.contentDOM.blur(),
    appendLine,
  };
}
