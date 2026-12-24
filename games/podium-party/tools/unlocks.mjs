// When each unlock is likely to turn up, for a weak, an average and a strong player (tools/unlocks.ts).
//   node tools/unlocks.mjs [--careers 300] [--csv]
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const outfile = resolve(root, "node_modules/.tests-tools/unlocks.cjs");
await build({
    entryPoints: [resolve(here, "unlocks.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile,
    tsconfig: resolve(root, "tsconfig.json"),
    define: { __PP_DEBUG__: "true", __PP_VERSION__: '"tools"', __PP_DEMO__: "false", __PP_STORE__: '""', __PP_FEEDBACK__: "null" },
    loader: { ".svg": "text", ".css": "empty" },
    logLevel: "error",
});
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, RATES: resolve(here, "lib/rates.json") } });
process.exit(run.status ?? 1);
