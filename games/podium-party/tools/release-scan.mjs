// Proves that no test hook reaches a player: neither release bundle may contain the harness, the
// bot or any URL flag, and (so the scan can't pass by looking for the wrong thing) the test bundle must.
//   node tools/release-scan.mjs        (after npm run build, build:demo and build:test)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// (a flag is asked for by name; one of the hammer's goals is called "greed" too, and is no flag)
const quoted = (name) => new RegExp("(?<!\\bid:\\s*)[\"'`]" + name + "[\"'`]");
const MARKS = [
    ["window.__game", /__game/],
    ["window.__screens", /__screens/],
    ["the stand-in for Steam", /Aunt Doreen/],
    ["URL flags (?name=value)", /URLSearchParams\(location\.search\)/],
    ...["bot", "manual", "maxdt", "greed", "sheet", "playtest", "steam"].map((n) => [`?${n}=`, quoted(n)]),
];

/** Every script in a build, joined. */
function bundle(dir) {
    const out = [];
    const walk = (d) => {
        for (const f of readdirSync(d)) {
            const p = resolve(d, f);
            if (statSync(p).isDirectory()) walk(p);
            else if (/\.(m?js|html)$/.test(f)) out.push(readFileSync(p, "utf8"));
        }
    };
    if (!existsSync(dir)) throw new Error(`${dir} has not been built`);
    walk(dir);
    return out.join("\n");
}

const release = bundle(resolve(root, "dist")) + bundle(resolve(root, "dist-demo"));
const test = bundle(resolve(root, "dist-test"));
let failed = 0;
for (const [name, re] of MARKS) {
    const inRelease = re.test(release);
    const inTest = re.test(test);
    const ok = !inRelease && inTest;
    if (!ok) failed++;
    console.log(`${ok ? "  ok  " : "  FAIL"} ${name.padEnd(26)} release: ${inRelease ? "FOUND" : "absent"}, test build: ${inTest ? "present" : "MISSING (the scan would prove nothing)"}`);
}
console.log(failed ? `${failed} FAILED` : "no test hook is in either release bundle");
process.exit(failed ? 1 : 0);
