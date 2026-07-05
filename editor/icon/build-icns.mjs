// Renders icon.svg to all macOS icon sizes and assembles AppIcon.icns.
// Usage: node icon/build-icns.mjs   (from the editor/ folder; needs playwright)
import {chromium} from "playwright";
import {execSync} from "child_process";
import {fileURLToPath} from "url";
import fs from "fs";
import path from "path";

const here = path.dirname(fileURLToPath(import.meta.url));
const svg = fs.readFileSync(path.join(here, "icon.svg"), "utf8");
const iconset = "/tmp/Jotdown.iconset";
const out = path.resolve(here, "../../AppIcon.icns");

fs.rmSync(iconset, {recursive: true, force: true});
fs.mkdirSync(iconset);

// macOS iconset spec: size × 1x/2x
const sizes = [
  ["icon_16x16.png", 16], ["icon_16x16@2x.png", 32],
  ["icon_32x32.png", 32], ["icon_32x32@2x.png", 64],
  ["icon_128x128.png", 128], ["icon_128x128@2x.png", 256],
  ["icon_256x256.png", 256], ["icon_256x256@2x.png", 512],
  ["icon_512x512.png", 512], ["icon_512x512@2x.png", 1024],
];

const browser = await chromium.launch();
for (const [name, px] of sizes) {
  const page = await browser.newPage({
    viewport: {width: px, height: px},
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<body style="margin:0;background:transparent">` +
    svg.replace('viewBox="0 0 1024 1024"',
      `viewBox="0 0 1024 1024" width="${px}" height="${px}"`) +
    `</body>`
  );
  await page.screenshot({path: path.join(iconset, name), omitBackground: true});
  await page.close();
}
await browser.close();

execSync(`iconutil -c icns ${iconset} -o ${out}`);
console.log("wrote", out);
