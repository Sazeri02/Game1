// The fast tests: every tests/*.test.ts and the motion check, bundled the way the game is (same
// engine aliases, same switches) and run without a browser.
//   npm test [-- name...]       e.g. npm test -- stride save
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "node_modules/.tests");
const wanted = process.argv.slice(2);
const files = readdirSync(resolve(root, "tests")).filter((f) => f.endsWith(".test.ts") && (!wanted.length || wanted.some((w) => f.includes(w))));
const entries = files.map((f) => resolve(root, "tests", f));
if (!wanted.length || wanted.includes("motion")) entries.push(resolve(root, "tools/motioncheck.ts"));

// (a clean checkout has no shaders yet: they are made from the engine's own files, before the first build or here)
if (!existsSync(resolve(root, "../../packages/dev/core/src/Shaders/shadowMap.fragment.ts"))) spawnSync(process.execPath, [resolve(root, "scripts/prepare-engine.mjs")], { stdio: "inherit", cwd: root });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
    entryPoints: entries,
    bundle: true,
    platform: "node",
    format: "cjs",
    outdir: out,
    entryNames: "[name]",
    outExtension: { ".js": ".cjs" },
    tsconfig: resolve(root, "tsconfig.json"),
    define: { __PP_DEBUG__: "true", __PP_VERSION__: '"test"', __PP_DEMO__: "false", __PP_STORE__: '"https://store.example/"', __PP_FEEDBACK__: "null" },
    // (only the build plugins ask for it, for its parser)
    external: ["vite"],
    loader: { ".svg": "text", ".css": "empty" },
    logLevel: "error",
});
const run = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...readdirSync(out).map((f) => resolve(out, f))], { stdio: "inherit", cwd: root });
process.exit(run.status ?? 1);
