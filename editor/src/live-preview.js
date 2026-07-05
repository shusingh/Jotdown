// The live-preview engine: walks the markdown syntax tree and builds
// decorations that hide formatting tokens and render widgets in their place.
//
// Reveal rule: tokens stay hidden EXCEPT on lines touched by the selection
// while the editor has focus. Blur renders everything; clicking a line
// reveals that line's raw markdown. One deliberate exception: ordered-list
// markers keep their display label even on the focused line (flipping
// "a." back to "1." under the cursor read as a bug).

import {Decoration, ViewPlugin} from "@codemirror/view";
import {syntaxTree} from "@codemirror/language";
import {
  BulletWidget, CheckboxWidget, HRWidget, LangBadgeWidget,
  OrderedMarkWidget, orderedLabel,
} from "./widgets.js";

const hide = Decoration.replace({});
const taskLine = Decoration.line({class: "cm-task-line"});
const taskDoneLine = Decoration.line({class: "cm-task-line cm-task-done"});
const quoteLine = Decoration.line({class: "cm-quote-line"});
const codeLine = Decoration.line({class: "cm-codeblock-line"});
const fenceLine = Decoration.line({class: "cm-codeblock-line cm-fence-line"});
const fenceHiddenLine = Decoration.line({class: "cm-codeblock-line cm-fence-line cm-fence-hidden"});
const inlineCodeMark = Decoration.mark({class: "cm-inline-code"});
const linkMark = (href) => Decoration.mark({class: "cm-md-link", attributes: {"data-href": href}});

/** Nesting depth of a list marker = enclosing list containers minus one. */
function listDepth(node) {
  let depth = 0;
  for (let p = node.parent; p; p = p.parent) {
    if (p.name === "BulletList" || p.name === "OrderedList") depth++;
  }
  return Math.max(0, depth - 1);
}

function buildDecorations(view) {
  const widgets = [];
  const doc = view.state.doc;

  // Hanging indents for list items: line number -> {hang, pad} in px, so
  // wrapped visual lines align under the item's text instead of the margin.
  const hanging = new Map();

  // Line numbers whose raw markdown stays visible.
  const active = new Set();
  if (view.hasFocus) {
    for (const r of view.state.selection.ranges) {
      const a = doc.lineAt(r.from).number, b = doc.lineAt(r.to).number;
      for (let n = a; n <= b; n++) active.add(n);
    }
  }
  const revealed = (from, to) => {
    const a = doc.lineAt(from).number, b = doc.lineAt(to).number;
    for (let n = a; n <= b; n++) if (active.has(n)) return true;
    return false;
  };
  // Hide a token unless its line is revealed; optionally swallow one
  // following space so the rendered text doesn't jump.
  const conceal = (from, to, eatSpace) => {
    if (revealed(from, to)) return;
    if (eatSpace && doc.sliceString(to, to + 1) === " ") to += 1;
    if (to > from) widgets.push(hide.range(from, to));
  };

  for (const {from, to} of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from, to,
      enter: (node) => {
        switch (node.name) {
          case "HeaderMark":
            // ATX "#" marks; setext underlines also use HeaderMark.
            conceal(node.from, node.to, true);
            break;

          case "EmphasisMark":
          case "StrikethroughMark":
            conceal(node.from, node.to, false);
            break;

          case "InlineCode":
            widgets.push(inlineCodeMark.range(node.from, node.to));
            break;

          case "CodeMark":
            // Inline backticks only, fence marks are handled per-line below.
            if (node.matchContext(["InlineCode"])) conceal(node.from, node.to, false);
            break;

          case "QuoteMark":
            conceal(node.from, node.to, true);
            break;

          case "Blockquote": {
            const a = doc.lineAt(node.from).number, b = doc.lineAt(node.to).number;
            for (let n = a; n <= b; n++) {
              widgets.push(quoteLine.range(doc.line(n).from));
            }
            break;
          }

          case "ListItem": {
            // Register a hanging indent for the item's own line. Widths
            // approximate the rendered widgets (bullet/checkbox) and the
            // leading-space nesting at the 13px UI font. CSS extends the
            // indent to wrapped visual lines automatically; lazy-continuation
            // paragraph lines deliberately stay flat.
            const first = doc.lineAt(node.from);
            const lead = (first.text.match(/^\s*/) || [""])[0].length;
            const isTask = !!node.node.getChild("Task");
            const hang = isTask ? 22 : 16;
            const pad = lead * 4;
            const cur = hanging.get(first.number);
            if (!cur || cur.hang + cur.pad < hang + pad) {
              hanging.set(first.number, {hang, pad});
            }
            break;
          }

          case "ListMark": {
            // Task markers are replaced together with their checkbox below.
            const inTask = node.node.parent && node.node.parent.getChild("Task");
            if (inTask) break;
            const text = doc.sliceString(node.from, node.to);
            const depth = listDepth(node.node);
            if (text === "-" || text === "*" || text === "+") {
              if (revealed(node.from, node.to)) break;
              let end = node.to;
              if (doc.sliceString(end, end + 1) === " ") end += 1;
              widgets.push(Decoration.replace({
                widget: new BulletWidget(depth),
              }).range(node.from, end));
            } else if (/^\d+[.)]$/.test(text)) {
              // No `revealed` check: ordered markers keep their Quip-style
              // label on the focused line too. The raw markdown keeps real
              // numbers; only the display changes.
              const num = parseInt(text, 10);
              widgets.push(Decoration.replace({
                widget: new OrderedMarkWidget(orderedLabel(num, depth)),
              }).range(node.from, node.to));
            }
            break;
          }

          case "Task": {
            const marker = node.node.getChild("TaskMarker");
            if (!marker) break;
            const checked = /x/i.test(doc.sliceString(marker.from, marker.to));
            const line = doc.lineAt(node.from);
            widgets.push((checked ? taskDoneLine : taskLine).range(line.from));
            if (!revealed(line.from, line.to)) {
              // Replace "- [ ] " (list mark through the space after the marker).
              const lm = node.node.parent ? node.node.parent.getChild("ListMark") : null;
              const start = lm ? lm.from : marker.from;
              let end = marker.to;
              if (doc.sliceString(end, end + 1) === " ") end += 1;
              widgets.push(
                Decoration.replace({widget: new CheckboxWidget(checked)}).range(start, end)
              );
            }
            break;
          }

          case "Link": {
            const urlNode = node.node.getChild("URL");
            const href = urlNode ? doc.sliceString(urlNode.from, urlNode.to) : "";
            widgets.push(linkMark(href).range(node.from, node.to));
            if (!revealed(node.from, node.to)) {
              // Hide "[" and "](url)", keep only the label text.
              const marks = node.node.getChildren("LinkMark");
              if (marks.length >= 2) {
                widgets.push(hide.range(marks[0].from, marks[0].to));
                widgets.push(hide.range(marks[1].from, node.to));
              }
            }
            break;
          }

          case "URL":
            // Bare/auto links (not inside [](...) which is handled above).
            if (!node.node.parent || node.node.parent.name !== "Link") {
              const href = doc.sliceString(node.from, node.to);
              widgets.push(linkMark(href).range(node.from, node.to));
            }
            break;

          case "HorizontalRule":
            if (!revealed(node.from, node.to)) {
              widgets.push(Decoration.replace({widget: new HRWidget()}).range(node.from, node.to));
            }
            break;

          case "FencedCode": {
            const first = doc.lineAt(node.from).number;
            const last = doc.lineAt(node.to).number;
            // Language tag from the opening fence's info string (```js → "js").
            const info = doc.line(first).text.match(/^\s*(?:```|~~~)\s*(\S+)/);
            const lang = info ? info[1] : "";
            for (let n = first; n <= last; n++) {
              const l = doc.line(n);
              const isFence = /^\s*(```|~~~)/.test(l.text);
              if (!isFence) {
                widgets.push(codeLine.range(l.from));
              } else if (active.has(n) || l.from === l.to) {
                widgets.push(fenceLine.range(l.from));
              } else {
                // Rendered fences collapse to slim strips (Obsidian-style);
                // the opening fence keeps its language badge.
                widgets.push(fenceHiddenLine.range(l.from));
                if (n === first && lang) {
                  widgets.push(Decoration.replace({
                    widget: new LangBadgeWidget(lang),
                  }).range(l.from, l.to));
                } else {
                  widgets.push(hide.range(l.from, l.to));
                }
              }
            }
            break;
          }
        }
      },
    });
  }

  // Standard CSS hanging indent: pull the first visual line back with a
  // negative text-indent and pad the whole line by the same amount.
  for (const [n, {hang, pad}] of hanging) {
    widgets.push(Decoration.line({
      attributes: {style: `text-indent:-${hang}px;padding-left:${hang + pad + 4}px`},
    }).range(doc.line(n).from));
  }

  return Decoration.set(
    widgets.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide),
    false
  );
}

export const livePreview = ViewPlugin.fromClass(
  class {
    constructor(view) { this.decorations = buildDecorations(view); }
    update(update) {
      if (update.docChanged || update.selectionSet || update.viewportChanged ||
          update.focusChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  {decorations: (v) => v.decorations}
);
