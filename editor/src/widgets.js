// Inline widgets rendered in place of raw markdown tokens: checkboxes,
// bullets, ordered-list markers, horizontal rules, and code-fence badges.

import {WidgetType} from "@codemirror/view";

/** Clickable task checkbox; the click handler lives in interactions.js. */
export class CheckboxWidget extends WidgetType {
  constructor(checked) { super(); this.checked = checked; }
  eq(other) { return other.checked === this.checked; }
  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = "cm-task-toggle";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    wrap.appendChild(box);
    return wrap;
  }
  ignoreEvent(e) { return e.type !== "mousedown" && e.type !== "click"; }
}

// Bullet glyph cycles with nesting depth, like Quip/Docs. Square second,
// at small sizes the disc and hollow circle read alike, so the square is
// the unambiguous first step.
const BULLET_GLYPHS = ["•", "▪", "◦"];

export class BulletWidget extends WidgetType {
  constructor(depth) { super(); this.depth = depth || 0; }
  eq(other) { return other.depth === this.depth; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-bullet";
    s.textContent = BULLET_GLYPHS[this.depth % BULLET_GLYPHS.length];
    return s;
  }
  ignoreEvent() { return false; }
}

/** 1 → "a", 2 → "b", …, 27 → "aa" (spreadsheet-column style). */
function toAlpha(n) {
  let s = "";
  while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); }
  return s;
}

function toRoman(n) {
  const table = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let s = "";
  for (const [v, r] of table) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Ordered markers display Quip-style by depth: 1. → a. → i. → 1. … */
export function orderedLabel(num, depth) {
  switch (depth % 3) {
    case 1: return toAlpha(num) + ".";
    case 2: return toRoman(num) + ".";
    default: return num + ".";
  }
}

export class OrderedMarkWidget extends WidgetType {
  constructor(label) { super(); this.label = label; }
  eq(other) { return other.label === this.label; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-ordered-mark";
    s.textContent = this.label;
    return s;
  }
  ignoreEvent() { return false; }
}

/** Dimmed language tag at a rendered code block's top-right corner. */
export class LangBadgeWidget extends WidgetType {
  constructor(lang) { super(); this.lang = lang; }
  eq(other) { return other.lang === this.lang; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-lang-badge";
    s.textContent = this.lang;
    return s;
  }
  ignoreEvent() { return true; }
}

/** Rendered `---` divider. */
export class HRWidget extends WidgetType {
  eq() { return true; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-hr";
    return s;
  }
  ignoreEvent() { return false; }
}
