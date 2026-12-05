import { build } from "esbuild";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
const text = (p) => readFileSync(p, "utf8");
const fixtures = Object.fromEntries(
  readdirSync("fixtures")
    .filter((x) => x.endsWith(".asm"))
    .sort()
    .map((f) => [f.slice(0, -4), text("fixtures/" + f)]),
);
const dir = "packages/machine-core/";
const core = readdirSync(dir)
  .filter((x) => x.endsWith(".ts"))
  .sort()
  .map((f) => "// " + dir + f + "\n\n" + text(dir + f))
  .join("\n\n");
const js = await build({
  entryPoints: ["apps/web/app.ts"],
  bundle: true,
  format: "iife",
  write: false,
  target: "es2022",
  minify: true,
  legalComments: "none",
  define: {
    FIXTURES: JSON.stringify(fixtures),
    CORE_SOURCE: JSON.stringify(core),
  },
});
const html = text("apps/web/index.html")
  .replace("/*STYLE*/", () => text("apps/web/style.css"))
  .replace("/*APP*/", () =>
    js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
  );
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", html);
console.log("Built dist/index.html (" + Buffer.byteLength(html) + " bytes)");
