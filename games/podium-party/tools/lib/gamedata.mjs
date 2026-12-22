// Reads the game's own data from its sources, bundled the way the tests are, so a script can use the
// same names, rules and pictures the game does.
//   const { EVENT_INFOS, ICONS } = await gamedata("game/types", "ui/icons");
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export async function gamedata(...modules) {
    const out = resolve(root, "node_modules/.gamedata");
    mkdirSync(out, { recursive: true });
    const file = resolve(out, `${modules.join("-").replace(/\W+/g, "-")}.cjs`);
    await build({
        stdin: { contents: modules.map((m) => `export * from "./src/${m}";`).join("\n"), resolveDir: root, loader: "ts" },
        bundle: true,
        platform: "node",
        format: "cjs",
        outfile: file,
        tsconfig: resolve(root, "tsconfig.json"),
        define: { __PP_DEBUG__: "true", __PP_VERSION__: '"data"', __PP_DEMO__: "false", __PP_STORE__: '""', __PP_FEEDBACK__: "null" },
        loader: { ".svg": "text", ".css": "empty" },
        logLevel: "error",
    });
    return createRequire(import.meta.url)(file);
}
