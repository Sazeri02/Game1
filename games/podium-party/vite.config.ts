import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform as esbuild } from "esbuild";
import { defineConfig, type Plugin } from "vite";
import { demoOnly } from "./scripts/demo.mjs";
import { leaveOut } from "./scripts/leaveOut.mjs";
import { notices } from "./scripts/notices.mjs";

// The game consumes the Babylon.js engine straight from this repository's sources
// (packages/dev/*/src) instead of a published npm build, so engine changes made in this
// fork show up in the game immediately.
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const enginePackage = (dir: string) => path.resolve(repoRoot, "packages/dev", dir, "src");

// Babylon's sources use TC39 decorators + `accessor` fields. Vite 8's Oxc transform keeps
// decorators as-is (browsers can't parse them yet), so - exactly like the repo's own devHost -
// we lower them with esbuild before Rolldown sees the modules.
function babylonDecoratorLowering(): Plugin {
    return {
        name: "babylon-tc39-decorators",
        enforce: "pre",
        async transform(code, id) {
            const file = id.split("?")[0];
            if (!/\.tsx?$/.test(file) || file.includes("/node_modules/")) {
                return null;
            }
            const result = await esbuild(code, {
                loader: file.endsWith("x") ? "tsx" : "ts",
                target: "es2022",
                sourcemap: true,
                sourcefile: file,
                tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
            });
            return { code: result.code, map: JSON.parse(result.map) };
        },
    };
}

// Optional engine peer dependencies (physics engines, draco...) the game never uses.
const optionalPeers = ["draco3dgltf", "ammo.js", "cannon", "oimo", "recast", "havok", "basis_transcoder"];
function stubOptionalPeers(): Plugin {
    const names = optionalPeers.map((p) => p.replace(".", "\\.")).join("|");
    const named = new RegExp(`import\\s+(?:type\\s+)?\\{([^}]*)\\}\\s+from\\s+['"](?:${names})['"];?`, "g");
    const star = new RegExp(`import\\s+(?:type\\s+)?\\*\\s+as\\s+(\\w+)\\s+from\\s+['"](?:${names})['"];?`, "g");
    const def = new RegExp(`import\\s+(?:type\\s+)?(\\w+)\\s+from\\s+['"](?:${names})['"];?`, "g");
    return {
        name: "stub-optional-engine-peers",
        enforce: "pre",
        transform(code, id) {
            if (!/\.[tj]sx?$/.test(id) || !optionalPeers.some((p) => code.includes(`"${p}"`))) {
                return null;
            }
            return code
                .replace(named, (_m, b: string) =>
                    b
                        .split(",")
                        .map((s) => s.trim().split(/\s+as\s+/).pop()!.trim())
                        .filter((n) => n && !n.startsWith("type "))
                        .map((n) => `const ${n} = undefined;`)
                        .join(" ")
                )
                .replace(star, (_m, ns: string) => `const ${ns} = {};`)
                .replace(def, (_m, d: string) => `const ${d} = undefined;`);
        },
    };
}

const read = <T>(file: string) => JSON.parse(readFileSync(path.resolve(here, file), "utf8")) as T;
const { version } = read<{ version: string }>("package.json");
/** The full game's page on Steam, or a search for it until Steam has given it a number. */
const { appId } = read<{ appId: number }>("desktop/steam.config.json");
const storePage = appId ? `https://store.steampowered.com/app/${appId}/` : "https://store.steampowered.com/search/?term=Podium%20Party";
/** Where the demo's feedback form sends what it is told to. Nowhere, until there is an address here. */
const { feedback } = read<{ feedback: string | null }>("demo.config.json");

// One switch for every test hook, URL flag and bot. On under `npm run dev` and in the test build
// (`npm run build:test`, mode "test", written to dist-test); off in `npm run build`, where the code
// behind it is dropped from the bundle. tools/release-scan.mjs checks that it really is gone.
// The demo is these sources again (mode "demo", or "demo-test" with the hooks) with most of the game
// left out: scripts/demo.mjs.
export default defineConfig(({ command, mode }) => ({
    base: "./",
    define: {
        __PP_DEBUG__: JSON.stringify(command === "serve" || mode.endsWith("test")),
        __PP_DEMO__: JSON.stringify(mode.startsWith("demo")),
        __PP_VERSION__: JSON.stringify(version),
        __PP_STORE__: JSON.stringify(storePage),
        __PP_FEEDBACK__: JSON.stringify(feedback),
    },
    oxc: false,
    plugins: [demoOnly(mode.startsWith("demo")), leaveOut(), babylonDecoratorLowering(), stubOptionalPeers(), notices()],
    resolve: {
        alias: {
            core: enginePackage("core"),
            materials: enginePackage("materials"),
            loaders: enginePackage("loaders"),
        },
    },
    server: {
        port: 5173,
        // This computer only. A development server runs the project's own source and must not face a
        // network; to put the game in front of a room, use `npm run playtest` (a plain file server).
        host: "127.0.0.1",
        fs: { allow: [repoRoot] },
    },
    build: {
        target: "es2022",
        outDir: { test: "dist-test", demo: "dist-demo", "demo-test": "dist-demo-test" }[mode] ?? "dist",
        chunkSizeWarningLimit: 4000,
        sourcemap: false,
        rolldownOptions: {
            output: {
                codeSplitting: {
                    // the engine and its shaders arrive whole: a shader fetched when something first
                    // appears is a hitch, and an update to the game leaves both of them as they were
                    groups: [
                        { name: "shaders", test: /[\\/]packages[\\/]dev[\\/]core[\\/]src[\\/]Shaders[\\/]/, priority: 2 },
                        { name: "engine", test: /[\\/]packages[\\/]dev[\\/]/, priority: 1 },
                    ],
                },
            },
        },
    },
}));
