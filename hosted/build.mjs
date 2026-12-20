import { build } from "vite";
import { rolldown } from "rolldown";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { gzipSync } from "node:zlib";
await build({ build: { outDir: ".build", emptyOutDir: true } });
const pages = {};
for (const file of readdirSync(".build", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!file.isFile()) continue;
  const ext = file.name.split(".").pop();
  const type = {
    js: "text/javascript",
    css: "text/css",
    svg: "image/svg+xml",
    woff2: "font/woff2",
    html: "text/html",
  }[ext];
  if (!type) throw Error("Unknown file format " + file.name);
  const loc = file.parentPath + "/" + file.name;
  const path = loc.replaceAll("\\", "/").split(".build/").pop();
  pages["/" + path] = [
    type,
    readFileSync(loc, ext === "woff2" ? "base64" : "utf8"),
  ];
}
if (!pages["/index.html"]) throw Error("Missing index");
mkdirSync("dist/server", { recursive: true });
cpSync(".openai/hosting.json", "dist/.openai/hosting.json");
cpSync("drizzle", "dist/.openai/drizzle", { recursive: true });
const bundle = await rolldown({ input: "worker.js", platform: "browser" });
const { output } = await bundle.generate({ format: "esm", minify: true });
if (output.length !== 1) throw Error("Worker must be a single module");
const code =
  "const STATIC_FILES=" + JSON.stringify(pages) + ";\n" + output[0].code;
writeFileSync("dist/server/index.js", code);
console.log("Worker gzip bytes", gzipSync(code).length);
