import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, transformWithEsbuild, type Plugin } from "vite";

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
            const result = await transformWithEsbuild(code, file, {
                target: "es2022",
                tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
            });
            return { code: result.code, map: result.map };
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

export default defineConfig({
    base: "./",
    oxc: false,
    plugins: [babylonDecoratorLowering(), stubOptionalPeers()],
    resolve: {
        alias: {
            core: enginePackage("core"),
            materials: enginePackage("materials"),
            loaders: enginePackage("loaders"),
        },
    },
    server: {
        port: 5173,
        host: true,
        fs: { allow: [repoRoot] },
    },
    build: {
        target: "es2022",
        outDir: "dist",
        chunkSizeWarningLimit: 4000,
        sourcemap: false,
    },
});
