// Type-checks the game sources. The Babylon engine sources are pulled in through path
// aliases and are type-checked by the monorepo's own build with its own settings, so
// diagnostics that originate inside packages/dev are filtered out here.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const res = spawnSync(process.execPath, [resolve(root, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", resolve(root, "tsconfig.json")], { cwd: root, encoding: "utf8" });
const lines = (res.stdout + res.stderr).split("\n");
const own = [];
let keep = false;
for (const line of lines) {
    if (/^\S.*\(\d+,\d+\): error/.test(line)) keep = line.startsWith("src/");
    if (keep && line.trim()) own.push(line);
}
if (own.length) {
    console.log(own.join("\n"));
    process.exit(1);
}
console.log("typecheck: game sources OK");
