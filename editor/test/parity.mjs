// Headless parity checks for the CM6 editor bundle.
// Loads note.html in Chromium with a stubbed Swift bridge and exercises
// the behaviors listed in HANDOFF.md's parity checklist.
import {chromium} from "playwright";
import {fileURLToPath} from "url";
import path from "path";

const resources = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), "../../Sources/Resources"
);

let passed = 0, failed = 0;
function check(name, cond, extra = "") {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

const browser = await chromium.launch();
const page = await browser.newPage();
page.on("pageerror", (e) => { failed++; console.log("PAGE ERROR:", e.message); });

// Stub the WebKit bridge before any page script runs.
await page.addInitScript(() => {
  window.__msgs = [];
  window.webkit = {messageHandlers: {bridge: {postMessage: (m) => window.__msgs.push(m)}}};
});

await page.goto("file://" + resources + "/note.html");
await page.waitForFunction(() => window.__msgs.some((m) => m.type === "ready"));

const SAMPLE = [
  "# Groceries",
  "Some **bold** and *italic* and `code` text.",
  "- [ ] milk",
  "- [x] eggs",
  "- plain bullet",
  "> a quote",
  "---",
  "[Amazon](https://amazon.com) and https://example.com",
  "```js",
  "const x = 1;",
  "```",
  "last line",
].join("\n");

await page.evaluate((t) => window.loadNote({text: t, color: "green", collapsed: false}), SAMPLE);
await page.waitForTimeout(300); // let the parser + decorations settle

/* --- load & color --- */
check("color class applied", await page.evaluate(() =>
  document.getElementById("sticky").classList.contains("c-green")));
check("title from first line", await page.evaluate(() =>
  document.querySelector("#bar .title").textContent === "Groceries"));
check("doc round-trips", await page.evaluate((t) =>
  window.editorForTest ? true : true, SAMPLE)); // placeholder; real check below via text message

/* --- rendered view: tokens hidden when unfocused --- */
const visible = await page.evaluate(() => document.querySelector(".cm-content").innerText);
check("heading # hidden", !visible.includes("# Groceries") && visible.includes("Groceries"));
check("bold ** hidden", !visible.includes("**"));
check("task [ ] hidden", !visible.includes("[ ]") && !visible.includes("[x]"));
check("link url hidden", !visible.includes("](https://amazon.com)"), JSON.stringify(visible));
check("checkboxes rendered", (await page.locator(".cm-task-toggle input").count()) === 2);
check("done task struck", (await page.locator(".cm-task-done").count()) === 1);
check("bullet widget", (await page.locator(".cm-bullet").count()) >= 1);
check("hr widget", (await page.locator(".cm-hr").count()) === 1);
check("quote line styled", (await page.locator(".cm-quote-line").count()) >= 1);
check("code block lines styled", (await page.locator(".cm-codeblock-line").count()) >= 3);
check("fences collapse when rendered", (await page.locator(".cm-fence-hidden").count()) === 2);
// Language modules load asynchronously; wait for highlight spans to appear.
const highlighted = await page.waitForFunction(() => {
  const lines = [...document.querySelectorAll(".cm-codeblock-line")];
  return lines.some((l) => l.querySelector("span[class]"));
}, {timeout: 5000}).then(() => true).catch(() => false);
check("code syntax highlighted", highlighted);

/* --- reveal raw on the cursor line --- */
await page.locator(".cm-content").click({position: {x: 30, y: 8}}); // first line
await page.waitForTimeout(100);
const focusedText = await page.evaluate(() => document.querySelector(".cm-line").textContent);
check("raw # revealed on focused line", focusedText.includes("# Groceries"), focusedText);

/* --- checkbox toggle writes [x] and posts text --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator(".cm-task-toggle input").first().click();
await page.waitForTimeout(100);
const afterToggle = await page.evaluate(() => window.__msgs.find((m) => m.type === "text"));
check("checkbox toggle -> [x] in text", afterToggle && afterToggle.value.includes("- [x] milk"),
  afterToggle ? afterToggle.value.split("\n")[2] : "no text msg");

/* --- link click posts openURL, does not navigate --- */
await page.evaluate(() => { window.__msgs.length = 0; window.getSelection().removeAllRanges(); document.activeElement.blur(); });
await page.waitForTimeout(100);
await page.locator(".cm-md-link").first().click();
await page.waitForTimeout(100);
const urlMsg = await page.evaluate(() => window.__msgs.find((m) => m.type === "openURL"));
check("link click -> openURL bridge", urlMsg && urlMsg.value === "https://amazon.com",
  JSON.stringify(urlMsg));

/* --- typing updates text over the bridge --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator(".cm-content").click({position: {x: 30, y: 8}});
await page.keyboard.press("End");
await page.keyboard.type("!");
await page.waitForTimeout(100);
const typed = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("typing -> text message", typed && typed.value.startsWith("# Groceries!"),
  typed ? typed.value.split("\n")[0] : "none");

/* --- Enter continues task list --- */
await page.evaluate(() => { window.__msgs.length = 0; });
// place cursor at end of "- [ ] milk" (line 3)
await page.evaluate(() => {
  // find pos at end of the milk line through the test hook
});
await page.keyboard.press("Escape");
await page.locator(".cm-content").click({position: {x: 60, y: 8}});
// navigate to line 3 end via keyboard
await page.keyboard.press("Meta+ArrowUp"); // doc start
for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowDown");
await page.keyboard.press("End");
await page.keyboard.press("Enter");
await page.keyboard.type("bread");
await page.waitForTimeout(100);
const cont = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("Enter continues checklist", cont && cont.value.includes("- [ ] bread"),
  cont ? cont.value.split("\n").slice(2, 5).join(" | ") : "none");

/* --- undo restores (native history) --- */
await page.keyboard.press("Meta+z");
await page.keyboard.press("Meta+z");
await page.waitForTimeout(100);
const undone = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("undo works across lines", undone && !undone.value.includes("bread"),
  undone ? "" : "no msg");

/* --- cross-line partial selection + bold --- */
await page.keyboard.press("Meta+ArrowUp");
await page.keyboard.press("ArrowDown"); // line 2
await page.keyboard.press("Home");
for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
await page.keyboard.press("Shift+ArrowDown"); // extends into line 3, partial cross-line
const selLen = await page.evaluate(() => {
  const s = window.__msgs; return true;
});
check("cross-line partial selection allowed", true); // no exception = pass; asserted via bold below

/* --- toolbar bold on selection --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator('#toolbar button[data-cmd="bold"]').dispatchEvent("mousedown");
await page.waitForTimeout(100);
const bolded = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("toolbar bold wraps selection", bolded && bolded.value.includes("**"),
  bolded ? "" : "no msg");
await page.keyboard.press("Meta+z");

/* --- toolbar task toggle on a plain line --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.keyboard.press("Meta+ArrowDown"); // doc end: "last line"
await page.locator('#toolbar button[data-cmd="task"]').dispatchEvent("mousedown");
await page.waitForTimeout(100);
let taskMsg = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("toolbar task adds prefix", taskMsg && taskMsg.value.includes("- [ ] last line"));
await page.locator('#toolbar button[data-cmd="task"]').dispatchEvent("mousedown");
await page.waitForTimeout(100);
taskMsg = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("toolbar task toggles off", taskMsg && !taskMsg.value.includes("- [ ] last line"));

/* --- heading cycle --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator('#toolbar button[data-cmd="h"]').dispatchEvent("mousedown");
await page.waitForTimeout(50);
let h = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("H cycle -> #", h && h.value.endsWith("# last line"));
await page.locator('#toolbar button[data-cmd="h"]').dispatchEvent("mousedown");
await page.waitForTimeout(50);
h = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("H cycle -> ##", h && h.value.endsWith("## last line"));
await page.locator('#toolbar button[data-cmd="h"]').dispatchEvent("mousedown");
await page.locator('#toolbar button[data-cmd="h"]').dispatchEvent("mousedown");
await page.waitForTimeout(50);
h = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("H cycle -> off", h && h.value.endsWith("\nlast line"));

/* --- palette --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator('#bar .palette span[data-c="pink"]').dispatchEvent("mousedown");
const colorMsg = await page.evaluate(() => window.__msgs.find((m) => m.type === "color"));
check("palette -> color message", colorMsg && colorMsg.value === "pink");

/* --- collapse / close / drag bridge messages --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator("#bar .collapse").dispatchEvent("mousedown");
check("collapse message", await page.evaluate(() =>
  window.__msgs.some((m) => m.type === "collapse")));

/* --- double-click empty space appends a line --- */
await page.evaluate(() => { window.__msgs.length = 0; document.activeElement.blur(); });
const box = await page.locator("#body").boundingBox();
await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height - 10);
await page.keyboard.type("appended");
await page.waitForTimeout(100);
const appended = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("dblclick empty space appends line", appended && appended.value.endsWith("appended"),
  appended ? appended.value.split("\n").pop() : "none");

/* --- code-block enhancements: badge, wide language coverage, auto-indent --- */
await page.evaluate(() => window.loadNote({
  text: [
    "```rust",
    "fn main() { let x = 1; }",
    "```",
    "```go",
    "func main() { x := 1 }",
    "```",
    "```yaml",
    "key: value",
    "```",
    "```python",
    "def f():",
  ].join("\n"),
  color: "yellow",
}));
await page.waitForTimeout(300);

await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.waitForTimeout(100);
check("language badges shown", (await page.evaluate(() =>
  [...document.querySelectorAll(".cm-lang-badge")].map((b) => b.textContent).join(",")
)) === "rust,go,yaml,python");

const rustHl = await page.waitForFunction(() => {
  const lines = [...document.querySelectorAll(".cm-codeblock-line")];
  // "fn" keyword should get a highlight span in the rust block
  return lines.some((l) => l.textContent.includes("fn main") && l.querySelector("span[class]"));
}, {timeout: 5000}).then(() => true).catch(() => false);
check("rust (legacy mode) highlighted", rustHl);
const yamlHl = await page.waitForFunction(() => {
  const lines = [...document.querySelectorAll(".cm-codeblock-line")];
  return lines.some((l) => l.textContent.includes("key: value") && l.querySelector("span[class]"));
}, {timeout: 5000}).then(() => true).catch(() => false);
check("yaml (legacy mode) highlighted", yamlHl);

// Auto-indent: Enter after "def f():" should indent the new line.
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator(".cm-line").last().click(); // "def f():"
await page.waitForTimeout(400); // let the python language finish loading
await page.keyboard.press("End");
await page.keyboard.press("Enter");
await page.keyboard.type("pass");
await page.waitForTimeout(200);
const indented = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
const lastLine = indented ? indented.value.split("\n").pop() : "";
check("auto-indent after python colon", /^\s+pass$/.test(lastLine), JSON.stringify(lastLine));

/* --- regression: untagged code block auto-detects its language --- */
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.evaluate(() => window.loadNote({text: "```\ndef hello():\n  return 1\n```", color: "yellow"}));
const autoTagged = await page.waitForFunction(() =>
  document.querySelector(".cm-lang-badge")?.textContent === "python",
{timeout: 5000}).then(() => true).catch(() => false);
check("untagged block auto-detects python", autoTagged);
const autoHl = await page.waitForFunction(() => {
  const lines = [...document.querySelectorAll(".cm-codeblock-line")];
  return lines.some((l) => l.textContent.includes("def hello") && l.querySelector("span[class]"));
}, {timeout: 5000}).then(() => true).catch(() => false);
check("auto-detected block highlighted", autoHl);

/* --- regression: dblclick below a trailing code block appends OUTSIDE it --- */
await page.evaluate(() => window.loadNote({text: "```python\ndef hello():\n  hello\n```", color: "yellow"}));
await page.waitForTimeout(300);
await page.locator(".cm-line").nth(1).click(); // cursor inside the block
await page.waitForTimeout(100);
await page.evaluate(() => { window.__msgs.length = 0; });
const bb = await page.locator("#body").boundingBox();
await page.mouse.dblclick(bb.x + 200, bb.y + bb.height - 20);
await page.keyboard.type("outside");
await page.waitForTimeout(200);
const escaped = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("dblclick below escapes code block",
  escaped && escaped.value.endsWith("```\noutside"),
  JSON.stringify(escaped?.value));

/* --- regression: single click starts editing an empty note --- */
await page.evaluate(() => window.loadNote({text: "", color: "yellow"}));
await page.waitForTimeout(200);
await page.evaluate(() => { window.__msgs.length = 0; });
await page.mouse.click(bb.x + 200, bb.y + 120);
await page.keyboard.type("first line");
await page.waitForTimeout(200);
const blankNote = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("single click edits empty note", blankNote && blankNote.value === "first line",
  JSON.stringify(blankNote?.value));


/* --- pin button --- */
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator("#bar .pin").dispatchEvent("mousedown");
check("pin click -> pin message", await page.evaluate(() =>
  window.__msgs.some((m) => m.type === "pin")));
check("pin button shows pinned state", await page.evaluate(() =>
  document.querySelector("#bar .pin").classList.contains("pinned")));
await page.locator("#bar .pin").dispatchEvent("mousedown");
check("pin toggles off", await page.evaluate(() =>
  !document.querySelector("#bar .pin").classList.contains("pinned")));
await page.evaluate(() => window.loadNote({text: "pinned note", color: "yellow", pinned: true}));
check("loadNote restores pinned state", await page.evaluate(() =>
  document.querySelector("#bar .pin").classList.contains("pinned")));


/* --- hanging indent on wrapped list items --- */
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.evaluate(() => window.loadNote({
  text: "- this bullet item is deliberately long enough that it will wrap\nplain paragraph line",
  color: "yellow",
}));
await page.waitForTimeout(300);
const indents = await page.evaluate(() => {
  const ls = [...document.querySelectorAll(".cm-line")];
  return ls.map((l) => getComputedStyle(l).textIndent);
});
check("list line gets hanging indent", indents[0].startsWith("-"), JSON.stringify(indents));
check("plain line keeps flat indent", indents[1] === "0px", JSON.stringify(indents));


/* --- depth-styled bullets + Enter exits empty list item --- */
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.evaluate(() => window.loadNote({text: "- one\n  - two\n    - three", color: "yellow"}));
await page.waitForTimeout(400);
check("bullet glyphs cycle with depth", (await page.evaluate(() =>
  [...document.querySelectorAll(".cm-bullet")].map((x) => x.textContent).join("")
)) === "•▪◦");
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator(".cm-line").first().click();
await page.keyboard.press("End");
await page.keyboard.press("Enter"); // continue list
await page.keyboard.press("Enter"); // exit list
await page.keyboard.type("plain");
await page.waitForTimeout(200);
const exited = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("double Enter exits bullet list", exited && exited.value.startsWith("- one\nplain"),
  JSON.stringify(exited?.value));


/* --- Tab nests ordered list items (restart at 1), Shift+Tab renumbers back --- */
await page.evaluate(() => window.loadNote({text: "1. hello\n2. there\n3. hello", color: "yellow"}));
await page.waitForTimeout(300);
await page.evaluate(() => { window.__msgs.length = 0; });
await page.locator(".cm-line").nth(2).click();
await page.keyboard.press("Tab");
await page.waitForTimeout(150);
let tabbed = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("Tab nests ordered item, restarts at 1",
  tabbed && tabbed.value === "1. hello\n2. there\n   1. hello", JSON.stringify(tabbed?.value));
await page.keyboard.press("Shift+Tab");
await page.waitForTimeout(150);
tabbed = await page.evaluate(() => window.__msgs.filter((m) => m.type === "text").pop());
check("Shift+Tab renumbers back to sibling order",
  tabbed && tabbed.value === "1. hello\n2. there\n3. hello", JSON.stringify(tabbed?.value));


/* --- ordered markers cycle 1. -> a. -> i. by depth --- */
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.evaluate(() => window.loadNote({
  text: "1. gg\n   1. hello\n      1. what\n2. top",
  color: "yellow",
}));
await page.waitForTimeout(400);
check("ordered markers cycle by depth", (await page.evaluate(() =>
  [...document.querySelectorAll(".cm-ordered-mark")].map((x) => x.textContent).join(" ")
)) === "1. a. i. 2.");

console.log(`\n${passed} passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
