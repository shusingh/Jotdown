// Visual styling: markdown highlight styles, the code-block color palette,
// and the editor chrome theme. Colors are chosen to stay readable on all
// six Linen tints (cream/mist/sage/blush/lavender/stone, soft, light paper
// backgrounds; the note gradients themselves live in note.html).

import {EditorView} from "@codemirror/view";
import {HighlightStyle} from "@codemirror/language";
import {tags} from "@lezer/highlight";

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

/** Rendered-markdown look (headings, bold, links, …). */
export const mdHighlight = HighlightStyle.define([
  // textDecoration: none overrides defaultHighlightStyle's heading underline.
  {tag: tags.heading, textDecoration: "none"},
  {tag: tags.heading1, fontSize: "19px", fontWeight: "700", lineHeight: "1.3", textDecoration: "none"},
  {tag: tags.heading2, fontSize: "16.5px", fontWeight: "700", lineHeight: "1.3", textDecoration: "none"},
  {tag: tags.heading3, fontSize: "14.5px", fontWeight: "700", lineHeight: "1.3", textDecoration: "none"},
  {tag: tags.heading4, fontWeight: "700"},
  {tag: tags.heading5, fontWeight: "700"},
  {tag: tags.heading6, fontWeight: "700"},
  {tag: tags.strong, fontWeight: "700"},
  {tag: tags.emphasis, fontStyle: "italic"},
  {tag: tags.strikethrough, textDecoration: "line-through"},
  {tag: tags.quote, color: "rgba(0,0,0,.6)"},
  {tag: tags.monospace, fontFamily: MONO, fontSize: "12px"},
  {tag: tags.link, color: "#1a55c0"},
  {tag: tags.url, color: "#1a55c0"},
  {tag: [tags.processingInstruction, tags.labelName], color: "rgba(0,0,0,.45)"},
]);

/** Code-block palette, warm darks that read on light sticky backgrounds. */
export const codeHighlight = HighlightStyle.define([
  {tag: [tags.keyword, tags.modifier, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: "#a626a4"},
  {tag: [tags.string, tags.special(tags.string), tags.character, tags.docString], color: "#50681c"},
  {tag: [tags.number, tags.integer, tags.float, tags.bool, tags.atom, tags.null], color: "#b25e09"},
  {tag: [tags.comment, tags.lineComment, tags.blockComment], color: "#8a8a7a", fontStyle: "italic"},
  {tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName], color: "#2b60c8"},
  {tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.variableName)], color: "#0f7a8a"},
  {tag: [tags.definition(tags.variableName), tags.definition(tags.propertyName)], color: "#7a4bb5"},
  {tag: [tags.propertyName, tags.attributeName], color: "#8a5a00"},
  {tag: [tags.variableName, tags.name], color: "#3a3a2e"},
  {tag: [tags.operator, tags.punctuation, tags.bracket, tags.separator], color: "#6a6a58"},
  {tag: [tags.regexp, tags.escape], color: "#b0362e"},
  {tag: [tags.tagName], color: "#b0362e"},
  {tag: [tags.meta, tags.annotation], color: "#8a8a7a"},
  {tag: tags.invalid, color: "#c02020"},
  {tag: tags.self, color: "#a626a4", fontStyle: "italic"},
]);

/** Editor chrome + widget CSS. */
export const theme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "13px",
    fontFamily: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif',
    color: "#3b382f",
    backgroundColor: "transparent",
  },
  ".cm-scroller": {
    fontFamily: "inherit",
    lineHeight: "1.45",
    padding: "10px 8px 14px",
    overflowY: "auto",
  },
  ".cm-content": {caretColor: "#3b382f", padding: "0"},
  "&.cm-focused": {outline: "none"},
  ".cm-line": {padding: "0 4px", borderRadius: "3px"},
  "&.cm-focused .cm-activeLine": {backgroundColor: "rgba(255,255,255,.55)"},
  ".cm-activeLine": {backgroundColor: "transparent"},
  ".cm-selectionBackground": {backgroundColor: "rgba(70,130,255,.30) !important"},
  "&.cm-focused .cm-selectionBackground": {backgroundColor: "rgba(70,130,255,.30) !important"},

  ".cm-inline-code": {
    fontFamily: MONO,
    fontSize: "12px",
    background: "rgba(0,0,0,.08)",
    borderRadius: "3px",
    padding: "0 3px",
  },
  ".cm-md-link": {color: "#1a55c0", cursor: "pointer"},

  // text-indent: 0 resets: the hanging-indent negative text-indent inherits
  // into inline-blocks and would shift their contents.
  ".cm-task-toggle": {display: "inline-block", paddingRight: "6px", textIndent: "0"},
  ".cm-task-toggle input": {
    margin: "0", verticalAlign: "-2px", accentColor: "#5a7d4a", cursor: "pointer",
  },
  ".cm-task-done": {textDecoration: "line-through", opacity: ".55"},

  ".cm-bullet": {
    paddingRight: "7px", paddingLeft: "2px",
    fontSize: "18px", lineHeight: "1", verticalAlign: "-2px",
    textIndent: "0", display: "inline-block",
  },
  ".cm-ordered-mark": {
    color: "rgba(0,0,0,.55)",
    textIndent: "0", display: "inline-block",
  },

  ".cm-quote-line": {
    paddingLeft: "8px !important",
    borderLeft: "3px solid rgba(0,0,0,.25)",
    borderRadius: "0",
  },

  ".cm-hr": {
    display: "inline-block",
    width: "100%",
    verticalAlign: "middle",
    borderTop: "1px solid rgba(0,0,0,.28)",
  },

  ".cm-codeblock-line": {
    fontFamily: MONO,
    fontSize: "12px",
    background: "rgba(0,0,0,.07)",
    borderRadius: "0",
  },
  ".cm-fence-line": {color: "rgba(0,0,0,.45)"},
  ".cm-fence-hidden": {height: "8px", lineHeight: "8px", position: "relative"},
  ".cm-lang-badge": {
    position: "absolute",
    top: "1px",
    right: "6px",
    fontSize: "9px",
    lineHeight: "1",
    letterSpacing: ".04em",
    textTransform: "lowercase",
    color: "rgba(0,0,0,.4)",
    fontFamily: MONO,
    userSelect: "none",
    pointerEvents: "none",
  },
});
