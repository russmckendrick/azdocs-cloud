// Draws the link previews and banners in public/social from the brand marks and the
// Contoso overview. Run it by hand after either changes: it needs Google Chrome.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const azdocs = process.env.AZDOCS_SOURCE ?? path.resolve(root, "../azdocs");
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shot = path.join(root, "src/generated/shots/overview.png");
if (!existsSync(shot)) throw new Error("No overview picture: run pnpm export:contoso first.");

const data = async (file, type) => `data:${type};base64,${(await readFile(file)).toString("base64")}`;
const lockup = await data(path.join(azdocs, "docs/marks/assets/azdocs-lockup-primary.svg"), "image/svg+xml");
const app = await data(shot, "image/png");

// wide: words beside the app. stacked: words above it.
const banners = [
  { name: "og", width: 1200, height: 630, layout: "wide" },
  { name: "github-azdocs", width: 1280, height: 640, layout: "wide", address: "github.com/russmckendrick/azdocs" },
  { name: "github-azdocs-cloud", width: 1280, height: 640, layout: "wide", address: "The website for azdocs" },
  { name: "readme", width: 1280, height: 420, layout: "wide" },
  { name: "x-header", width: 1500, height: 500, layout: "wide" },
  { name: "linkedin", width: 1584, height: 396, layout: "wide" },
  { name: "square", width: 1080, height: 1080, layout: "stacked" },
];

const page = ({ width, height, layout, address = "azdocs.cloud" }) => {
  // Everything scales with the shorter side, so one design fits every shape.
  const unit = layout === "stacked" ? width / 1080 : Math.min(width / 1200, height / 560);
  const px = (n) => `${Math.round(n * unit)}px`;
  const stacked = layout === "stacked";
  return `<!doctype html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box }
  body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative; color: #1d1d1f;
    background: radial-gradient(120% 90% at 85% 0%, #dcecff 0%, #f3f7fd 45%, #fff 100%);
    font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif }
  .words { position: absolute; left: ${px(64)}; ${stacked ? `top: ${px(72)}; right: ${px(64)}` : "top: 50%; transform: translateY(-50%)"} }
  .words img { display: block; width: ${px(stacked ? 300 : 230)} }
  h1 { font-size: ${px(stacked ? 84 : 58)}; line-height: 1.06; letter-spacing: -0.035em; font-weight: 700; margin-top: ${px(34)} }
  h1 em { font-style: normal; color: #0060bf; display: block }
  p { font-size: ${px(stacked ? 30 : 23)}; color: #56565c; margin-top: ${px(24)}; font-weight: 500 }
  .app { position: absolute; display: block; border-radius: ${px(14)}; border: 1px solid #0000001a;
    box-shadow: 0 ${px(30)} ${px(80)} #0a3a7a33, 0 ${px(4)} ${px(14)} #0a3a7a1f;
    ${stacked
      ? `left: ${px(64)}; top: ${px(560)}; width: ${px(1180)}`
      : `left: ${Math.round(width * 0.51)}px; top: ${Math.round(height * 0.14)}px; width: ${Math.round(width * 0.66)}px`} }
  </style>
  <img class="app" src="${app}" alt="">
  <div class="words"><img src="${lockup}" alt="">
    <h1>Your Azure estate.<em>In plain sight.</em></h1>
    <p>${address}</p></div>`;
};

const work = await mkdtemp(path.join(tmpdir(), "azdocs-banners-"));
try {
  for (const banner of banners) {
    const html = path.join(work, `${banner.name}.html`);
    await writeFile(html, page(banner));
    execFileSync(chrome, [
      "--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
      `--window-size=${banner.width},${banner.height}`,
      `--screenshot=${path.join(root, "public/social", banner.name + ".png")}`,
      `file://${html}`,
    ], { stdio: "ignore" });
    console.log(banner.name);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
