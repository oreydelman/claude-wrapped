// Render a list of frames (or beats with a "b" prefix) to JPGs for review.
// usage: node scripts/stills.mjs b2 b9 300 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";

const FPB = (30 * 60) / 112;
const args = process.argv.slice(2);
const frames = args.map((a) => (a.startsWith("b") ? Math.round(parseFloat(a.slice(1)) * FPB) : parseInt(a, 10)));
const root = path.resolve(import.meta.dirname, "..");
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, alias: { ...(c.resolve?.alias ?? {}), "@": path.join(root, "src") } } }) });
const composition = await selectComposition({ serveUrl, id: "ClaudeWrapped" });
fs.mkdirSync(path.join(root, "out/stills"), { recursive: true });
for (let i = 0; i < frames.length; i++) {
  const out = path.join(root, `out/stills/${args[i]}.jpg`);
  await renderStill({ composition, serveUrl, frame: frames[i], output: out, scale: 0.5, imageFormat: "jpeg", jpegQuality: 85 });
  console.log(out);
}
