// Editing commands: toolbar actions and Quip-style list keys.

import {EditorSelection} from "@codemirror/state";

/* ---------- list indent / outdent (Tab / Shift+Tab) ---------- */

const LIST_LINE_RE = /^(\s*)([-*+]\s+\[[ xX]\]\s*|[-*+]\s+|\d+[.)]\s+)(.*)$/;

/**
 * Nest or un-nest the selected list lines.
 *
 * Indent targets the PARENT item's text column (3 cols for "1. ", 2 for
 * "- ") because a fixed 2-space unit is too shallow for ordered lists to
 * parse as nested. A freshly nested ordered item restarts at 1; outdenting
 * renumbers it to continue the destination level (sibling number + 1).
 *
 * Returns false on non-list lines so other Tab handlers (indentWithTab
 * inside code blocks) still run.
 */
export function indentListItem(view, dir) {
  const {state} = view;
  const sel = state.selection.main;
  const startLine = state.doc.lineAt(sel.from), endLine = state.doc.lineAt(sel.to);
  const changes = [];
  for (let n = startLine.number; n <= endLine.number; n++) {
    const line = state.doc.line(n);
    const m = line.text.match(LIST_LINE_RE);
    if (!m) return false;
    const [, lead, marker, rest] = m;
    const ordered = /^\d/.test(marker);
    if (dir > 0) {
      const prev = n > 1 ? state.doc.line(n - 1).text.match(LIST_LINE_RE) : null;
      if (!prev) return false; // nothing to nest under
      const targetLead = prev[1].length + prev[2].length;
      if (targetLead <= lead.length) return true; // already at/below that depth
      const newMarker = ordered ? "1. " : marker;
      changes.push({from: line.from, to: line.to,
        insert: " ".repeat(targetLead) + newMarker + rest});
    } else {
      if (!lead.length) return true; // already top level
      // Outdent to the nearest shallower list line above.
      let target = 0, siblingNum = 0;
      for (let k = n - 1; k >= 1; k--) {
        const pm = state.doc.line(k).text.match(LIST_LINE_RE);
        if (!pm) break;
        if (pm[1].length < lead.length) {
          target = pm[1].length;
          const num = pm[2].match(/^(\d+)/);
          if (num) siblingNum = parseInt(num[1], 10);
          break;
        }
      }
      const newMarker = ordered ? `${siblingNum + 1}. ` : marker;
      changes.push({from: line.from, to: line.to,
        insert: " ".repeat(target) + newMarker + rest});
    }
  }
  if (changes.length) view.dispatch({changes, userEvent: "input.indent"});
  return true;
}

/**
 * Enter on an EMPTY list item exits the list: the marker dissolves and the
 * cursor lands at the start of a plain line (Quip behavior). Returns false
 * otherwise so markdownKeymap's Enter continues the list normally.
 */
export function exitEmptyListItem(view) {
  const {state} = view;
  const sel = state.selection.main;
  if (!sel.empty) return false;
  const line = state.doc.lineAt(sel.head);
  if (sel.head !== line.to) return false; // only at end of line
  if (!/^\s*(?:[-*+]\s+\[[ xX]\]\s*|[-*+]\s*|\d+[.)]\s*)$/.test(line.text)) return false;
  view.dispatch({
    changes: {from: line.from, to: line.to, insert: ""},
    selection: EditorSelection.cursor(line.from),
    userEvent: "delete",
  });
  return true;
}

/* ---------- toolbar commands ---------- */

const PREFIX_RE = /^(\s*)(#{1,3}\s+|[-*+]\s+\[[ xX]\]\s?|[-*+]\s+|>\s?)/;
const stripPrefix = (s) => s.replace(PREFIX_RE, "$1");

function linePrefix(s) {
  const m = s.match(/^\s*(#{1,3}\s|[-*+]\s+\[[ xX]\]|[-*+]\s|>)/);
  return m ? m[1].trim().replace(/\s+/g, " ") : "";
}

/** Unique document lines touched by any selection range, in order. */
function selectedLines(state) {
  const lines = [];
  const seen = new Set();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number, b = state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) {
      if (!seen.has(n)) { seen.add(n); lines.push(state.doc.line(n)); }
    }
  }
  return lines;
}

/** Toggle a line prefix ("- ", "- [ ] ", "> ") across all selected lines:
    if every content line already has it, strip it; otherwise apply it. */
function togglePrefix(view, prefix) {
  const state = view.state;
  const lines = selectedLines(state);
  const content = lines.filter((l) => l.text.trim());
  const targets = content.length ? content : lines;
  const allHave = targets.every(
    (l) => !l.text.trim() || linePrefix(l.text) === prefix.trim().replace(/\s+/g, " ")
  );
  const changes = [];
  for (const l of targets) {
    if (!l.text.trim() && content.length) continue;
    const rest = stripPrefix(l.text);
    const next = allHave ? rest : prefix + rest;
    if (next !== l.text) changes.push({from: l.from, to: l.to, insert: next});
  }
  if (changes.length) view.dispatch({changes, userEvent: "input"});
  return true;
}

/** Cycle heading level H1 → H2 → H3 → none, driven by the first content line. */
function cycleHeading(view) {
  const state = view.state;
  const lines = selectedLines(state);
  const first = lines.find((l) => l.text.trim()) || lines[0];
  if (!first) return true;
  const m = first.text.match(/^(#{1,3})\s/);
  const changes = [];
  for (const l of lines) {
    if (!l.text.trim() && lines.length > 1) continue;
    const rest = stripPrefix(l.text);
    const next = !m ? "# " + rest
      : m[1].length < 3 ? "#".repeat(m[1].length + 1) + " " + rest
      : rest;
    if (next !== l.text) changes.push({from: l.from, to: l.to, insert: next});
  }
  if (changes.length) view.dispatch({changes, userEvent: "input"});
  return true;
}

/** Wrap each selection range with a mark; an empty selection inserts a pair
    and places the cursor between the marks. */
function wrapSelection(view, mark) {
  view.dispatch(view.state.changeByRange((range) => {
    if (range.empty) {
      return {
        changes: {from: range.from, insert: mark + mark},
        range: EditorSelection.cursor(range.from + mark.length),
      };
    }
    return {
      changes: [
        {from: range.from, insert: mark},
        {from: range.to, insert: mark},
      ],
      range: EditorSelection.range(range.from + mark.length, range.to + mark.length),
    };
  }));
  return true;
}

/** Insert [text](url); "url" ends up selected so it can be typed over. */
function insertLink(view) {
  const state = view.state;
  view.dispatch(state.changeByRange((range) => {
    const text = range.empty ? "text" : state.doc.sliceString(range.from, range.to);
    const insert = "[" + text + "](url)";
    return {
      changes: {from: range.from, to: range.to, insert},
      range: EditorSelection.range(
        range.from + text.length + 3,
        range.from + text.length + 6
      ),
    };
  }));
  return true;
}

function insertHR(view) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  view.dispatch({
    changes: {from: line.to, insert: "\n---\n"},
    selection: EditorSelection.cursor(line.to + 5),
    userEvent: "input",
  });
  return true;
}

/** Wrap the selected lines in ``` fences. */
function wrapCodeBlock(view) {
  const lines = selectedLines(view.state);
  const first = lines[0], last = lines[lines.length - 1];
  view.dispatch({
    changes: [
      {from: first.from, insert: "```\n"},
      {from: last.to, insert: "\n```"},
    ],
    selection: EditorSelection.cursor(first.from + 4),
    userEvent: "input",
  });
  return true;
}

/** Dispatch a toolbar command by name (the data-cmd values in note.html). */
export function applyCmd(view, cmd) {
  switch (cmd) {
    case "h":         cycleHeading(view); break;
    case "task":      togglePrefix(view, "- [ ] "); break;
    case "bullet":    togglePrefix(view, "- "); break;
    case "quote":     togglePrefix(view, "> "); break;
    case "bold":      wrapSelection(view, "**"); break;
    case "italic":    wrapSelection(view, "*"); break;
    case "code":      wrapSelection(view, "`"); break;
    case "link":      insertLink(view); break;
    case "hr":        insertHR(view); break;
    case "codeblock": wrapCodeBlock(view); break;
  }
  view.focus();
}
