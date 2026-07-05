// Renders note.html with sample content and saves screenshots (focused and
// unfocused) for a quick visual check of the live-preview styling.
import {chromium} from "playwright";
import {fileURLToPath} from "url";
import path from "path";

const resources = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), "../../Sources/Resources"
);
const out = process.argv[2] || "/tmp/markstickies";

const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 320, height: 420}});
await page.addInitScript(() => {
  window.webkit = {messageHandlers: {bridge: {postMessage: () => {}}}};
});
await page.goto("file://" + resources + "/note.html");
await page.evaluate(() => window.loadNote({
  text: [
    "# Todo",
    "Some **bold**, *italic*, `code`.",
    "- [ ] milk",
    "- [x] eggs",
    "- a bullet",
    "> a quote",
    "---",
    "[link](https://example.com)",
    "```js",
    "const x = 42;",
    "```",
  ].join("\n"),
  color: "yellow",
}));
await page.waitForTimeout(1200);
await page.screenshot({path: out + "-rendered.png"});
await page.locator(".cm-content").click({position: {x: 30, y: 24}});
await page.waitForTimeout(200);
await page.screenshot({path: out + "-editing.png"});
await browser.close();
console.log("saved", out + "-rendered.png", out + "-editing.png");
