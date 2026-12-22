// Everything, in a safe order, with its own servers:
//   npm run check                 the lot
//   npm run check -- --quick      type check, tests, builds and scans (no browser)
//   npm run check -- --only savecheck,partycheck
//   npm run check -- --skip memorycheck
// Prints one table at the end and exits non-zero if anything failed. Logs: tools/out/check/.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const logs = resolve(root, "tools/out/check");
mkdirSync(logs, { recursive: true });
const args = process.argv.slice(2);
const list = (name) => (args.includes(name) ? args[args.indexOf(name) + 1].split(",") : null);
const only = list("--only");
const skip = list("--skip") ?? [];
const quick = args.includes("--quick");
const node = process.execPath;
const TSX = ["--import", "./tests/setup.mjs", "--import", "tsx"];

/** needs: "built" the served test build, "dev" the dev server. known: fails until that milestone. */
const STEPS = [
    { name: "typecheck", what: "types", run: [node, "scripts/typecheck.mjs"] },
    { name: "test", what: "unit tests and motion check", run: [node, "tools/test.mjs"] },
    { name: "build", what: "release build", run: ["npm", "run", "build"] },
    { name: "build:test", what: "test build", run: ["npm", "run", "build:test"] },
    { name: "release-scan", what: "no test hooks in the release bundle", run: [node, "tools/release-scan.mjs"] },
    { name: "audit", what: "no critical or high advisories", run: ["npm", "audit", "--audit-level=high"] },
    { name: "simulate", what: "stride balance", run: [node, ...TSX, "tools/simulate-stride.ts"] },
    { name: "damagecheck", what: "damaged saves", needs: "built", run: [node, "tools/damagecheck.mjs"], known: "M1" },
    { name: "errorcheck", what: "errors inside events", needs: "built", run: [node, "tools/errorcheck.mjs"], known: "M1" },
    { name: "padcheck", what: "menus with a pad alone", needs: "built", run: [node, "tools/padcheck.mjs"], known: "M2" },
    { name: "controlscheck", what: "each player's own keys", needs: "built", run: [node, "tools/controlscheck.mjs"] },
    { name: "savecheck", what: "checkpoint and resume", needs: "built", run: [node, "tools/savecheck.mjs"] },
    { name: "tourcheck", what: "Rival Tour", needs: "built", run: [node, "tools/tourcheck.mjs"] },
    { name: "gamescheck", what: "two-player Summer Games", needs: "built", run: [node, "tools/gamescheck.mjs"] },
    { name: "circuitcheck", what: "Sunset Circuit", needs: "built", run: [node, ...TSX, "tools/circuitcheck.mjs"] },
    { name: "partycheck", what: "every event with a party", needs: "built", run: [node, "tools/partycheck.mjs"], minutes: 20 },
    { name: "memorycheck", what: "36 events without a leak", needs: "built", run: [node, "tools/memorycheck.mjs"], known: "M1", minutes: 45 },
    { name: "audio-check", what: "the mix", needs: "dev", run: [node, "tools/audio-check.mjs"] },
];

const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

function run(step, env) {
    return new Promise((ok) => {
        const [cmd, ...rest] = step.run;
        const child = spawn(cmd, rest, { cwd: root, env: { ...process.env, ...env } });
        let out = "";
        const keep = (d) => (out += d);
        child.stdout.on("data", keep);
        child.stderr.on("data", keep);
        const timer = setTimeout(() => { out += `\ntimed out after ${step.minutes ?? 10} minutes`; child.kill("SIGKILL"); }, (step.minutes ?? 10) * 60_000);
        child.on("close", (code) => {
            clearTimeout(timer);
            writeFileSync(resolve(logs, `${step.name.replace(":", "-")}.log`), out);
            ok({ code: code ?? 1, out });
        });
    });
}

const steps = STEPS.filter((s) => (only ? only.includes(s.name) : !(quick && s.needs)) && !skip.includes(s.name));
const results = [];
let site = null;
let dev = null;
const started = Date.now();
try {
    for (const step of steps) {
        const env = {};
        if (step.needs === "built") {
            site ??= await serve(resolve(root, "dist-test"));
            env.GAME_URL = `http://127.0.0.1:${site.address().port}`;
        }
        if (step.needs === "dev") {
            if (!dev) {
                const port = await freePort();
                dev = { port, child: spawn(node, ["node_modules/vite/bin/vite.js", "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" }) };
                for (let i = 0; i < 100; i++) {
                    if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break;
                    await new Promise((r) => setTimeout(r, 200));
                }
            }
            env.GAME_URL = `http://127.0.0.1:${dev.port}`;
        }
        process.stdout.write(`${step.name} ... `);
        const t0 = Date.now();
        const { code, out } = await run(step, env);
        const state = code === 0 ? (step.known ? "fixed" : "pass") : step.known ? "known" : "FAIL";
        results.push({ ...step, state, seconds: (Date.now() - t0) / 1000 });
        console.log(`${state} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        if (state === "FAIL") console.log(out.trim().split("\n").slice(-25).map((l) => `    ${l}`).join("\n"));
    }
} finally {
    site?.close();
    dev?.child.kill();
}

const LABEL = { pass: "pass", fixed: "pass (was a known defect: drop its `known` mark)", FAIL: "FAIL", known: "known defect, due in " };
console.log(`\n${"check".padEnd(15)}${"what it covers".padEnd(38)}${"time".padStart(7)}  result`);
console.log("-".repeat(78));
for (const r of results) console.log(`${r.name.padEnd(15)}${r.what.padEnd(38)}${`${r.seconds.toFixed(0)} s`.padStart(7)}  ${LABEL[r.state]}${r.state === "known" ? r.known : ""}`);
console.log("-".repeat(78));
const failed = results.filter((r) => r.state === "FAIL").length;
console.log(`${results.length} checks, ${failed} failed, ${results.filter((r) => r.state === "known").length} known defects, ${((Date.now() - started) / 60000).toFixed(1)} minutes`);
process.exit(failed ? 1 : 0);
