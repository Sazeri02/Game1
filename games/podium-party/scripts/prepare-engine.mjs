// Prepares the Babylon.js engine sources that live in this repository (packages/dev/*)
// so the game can import them directly from source.
//
// Babylon keeps its shaders as .fx files and generates the matching .ts modules at build
// time (they are git-ignored). This script bundles the repository's own build tools
// (packages/dev/buildTools) with esbuild and runs their shader generator for every engine
// package the game uses. Generated files are only rewritten when their content changes,
// so running it before every dev/build is cheap.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const gameRoot = resolve(here, "..");
const repoRoot = resolve(gameRoot, "../..");
const toolsEntry = resolve(repoRoot, "packages/dev/buildTools/src/index.ts");
const outDir = resolve(gameRoot, "node_modules/.engine-tools");
const outFile = resolve(outDir, "build-tools.cjs");

if (!existsSync(toolsEntry)) {
    console.error(`[prepare-engine] Could not find Babylon build tools at ${toolsEntry}`);
    process.exit(1);
}

mkdirSync(outDir, { recursive: true });

await build({
    entryPoints: [toolsEntry],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    outfile: outFile,
    logLevel: "error",
    // The build tools' third party deps (glob, chokidar) are installed in the game's node_modules.
    nodePaths: [resolve(gameRoot, "node_modules")],
});

// Engine packages whose shaders the game uses. Core must come first.
const enginePackages = [
    { dir: "packages/dev/core", args: ["--isCore"] },
    { dir: "packages/dev/materials", args: ["--package", "materials"] },
];

for (const pkg of enginePackages) {
    const cwd = resolve(repoRoot, pkg.dir);
    const started = performance.now();
    execFileSync(process.execPath, [outFile, "-c", "build-shaders", ...pkg.args], { cwd, stdio: ["ignore", "ignore", "inherit"] });
    console.log(`[prepare-engine] shaders ready for ${pkg.dir} (${Math.round(performance.now() - started)} ms)`);
}
