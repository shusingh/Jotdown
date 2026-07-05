// Pointer interactions on rendered widgets: checkbox toggling and link opening.

import {EditorView} from "@codemirror/view";

/** Flip the "[ ]"/"[x]" of the task item on the line containing pos. */
function toggleTaskAt(view, pos) {
  const line = view.state.doc.lineAt(pos);
  const m = line.text.match(/^(\s*[-*+]\s+\[)( |x|X)(\])/);
  if (!m) return false;
  const boxPos = line.from + m[1].length;
  const next = m[2] === " " ? "x" : " ";
  view.dispatch({changes: {from: boxPos, to: boxPos + 1, insert: next}});
  return true;
}

/**
 * DOM handlers for the rendered widgets. Links post their href to the host
 * (which forwards it over the Swift bridge) instead of navigating.
 */
export function interactionHandlers(onOpenURL) {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      const t = event.target;
      if (t instanceof HTMLInputElement && t.type === "checkbox") {
        const pos = view.posAtDOM(t.parentNode);
        event.preventDefault();
        toggleTaskAt(view, pos);
        return true;
      }
      const link = t instanceof Element ? t.closest(".cm-md-link") : null;
      if (link && link.dataset.href) {
        event.preventDefault();
        onOpenURL(link.dataset.href);
        return true;
      }
      return false;
    },
  });
}
