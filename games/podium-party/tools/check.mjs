// Everything, in a safe order, with its own servers:
//   npm run check                 the lot
//   npm run check -- --quick      type check, tests, builds and scans (no browser)
//   npm run check -- --only savecheck,partycheck
//   npm run check -- --skip memorycheck
// Prints one table at the end and exits non-zero if anything failed. Logs: tools/out/check/.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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

/** Why the packaged game cannot be tried on this machine, if it cannot. */
function noDesktop() {
    if (process.platform !== "linux") return "the packaged game is tried on Linux";
    if (!existsSync(resolve(root, "desktop/node_modules/electron"))) return "needs `npm ci --prefix desktop`";
    if (["Xvfb", "ffmpeg", "setpriv"].some((c) => spawnSync("which", [c]).status !== 0)) return "needs Xvfb, ffmpeg and setpriv";
    return null;
}

/** needs: "built" the served test build, "dev" the dev server. known: fails until that milestone. */
const STEPS = [
    { name: "typecheck", what: "types", run: [node, "scripts/typecheck.mjs"] },
    { name: "test", what: "unit tests and motion check", run: [node, "tools/test.mjs"] },
    { name: "textscan", what: "every word goes through the translator", run: [node, "tools/textscan.mjs"] },
    { name: "strings", what: "every language has every sentence", run: [node, "tools/strings.mjs", "--check"] },
    { name: "reviewsheets", what: "what a native speaker is given is what the game says", run: [node, "tools/reviewsheets.mjs", "--check"] },
    { name: "build", what: "release build", run: ["npm", "run", "build"] },
    { name: "build:demo", what: "the demo", run: ["npm", "run", "build:demo"] },
    { name: "build:test", what: "test build", run: ["npm", "run", "build:test"] },
    { name: "build:demo:test", what: "test build of the demo", run: ["npm", "run", "build:demo:test"] },
    { name: "release-scan", what: "no test hooks in what is released", run: [node, "tools/release-scan.mjs"] },
    { name: "demoscan", what: "nothing of the full game in the demo", run: [node, "tools/democheck.mjs", "--scan"] },
    { name: "audit", what: "no critical or high advisories", run: ["npm", "audit", "--audit-level=high"] },
    { name: "audit:desktop", what: "the same for the desktop shell", run: ["npm", "audit", "--audit-level=high", "--prefix", "desktop"] },
    { name: "steamfiles", what: "Steam is told what the game does", run: [node, "tools/steamfiles.mjs", "--check"] },
    { name: "storecheck", what: "the store page kit, at Steam's sizes", run: [node, "tools/storecheck.mjs"] },
    { name: "simulate", what: "stride balance", run: [node, ...TSX, "tools/simulate-stride.ts"] },
    { name: "damagecheck", what: "damaged saves", needs: "built", run: [node, "tools/damagecheck.mjs"] },
    { name: "errorcheck", what: "errors inside events", needs: "built", run: [node, "tools/errorcheck.mjs"] },
    { name: "padcheck", what: "menus with a pad alone", needs: "built", run: [node, "tools/padcheck.mjs"] },
    { name: "devicecheck", what: "the whole game on a pad, then on a keyboard", needs: "built", run: [node, "tools/devicecheck.mjs"] },
    { name: "mousecheck", what: "menus with a mouse alone", needs: "built", run: [node, "tools/mousecheck.mjs"] },
    { name: "handscheck", what: "every event by keyboard, pad, taps and the wrong way round", needs: "built", run: [node, "tools/handscheck.mjs"], minutes: 20 },
    { name: "glyphshots", what: "each pad's own buttons", needs: "built", run: [node, "tools/glyphshots.mjs"] },
    { name: "textcheck", what: "nothing under 12 px, nothing printed over anything", needs: "built", run: [node, "tools/textcheck.mjs"], minutes: 60 },
    { name: "flashcheck", what: "under three flashes a second", needs: "built", run: [node, "tools/flashcheck.mjs"], minutes: 45 },
    { name: "controlscheck", what: "each player's own keys", needs: "built", run: [node, "tools/controlscheck.mjs"] },
    { name: "sleepcheck", what: "the lid shut in the middle of an event", needs: "built", run: [node, "tools/sleepcheck.mjs"] },
    { name: "savecheck", what: "checkpoint and resume", needs: "built", run: [node, "tools/savecheck.mjs"] },
    { name: "tourcheck", what: "Rival Tour", needs: "built", run: [node, "tools/tourcheck.mjs"] },
    { name: "gamescheck", what: "two-player Summer Games", needs: "built", run: [node, "tools/gamescheck.mjs"] },
    { name: "circuitcheck", what: "Sunset Circuit", needs: "built", run: [node, ...TSX, "tools/circuitcheck.mjs"] },
    { name: "seasoncheck", what: "a whole Season, played", needs: "built", run: [node, "tools/seasoncheck.mjs"], minutes: 60 },
    { name: "ghostcheck", what: "ghosts of your own best", needs: "built", run: [node, "tools/ghostcheck.mjs"], minutes: 20 },
    { name: "langcheck", what: "a language two fifths longer than English fits every screen", needs: "built", run: [node, "tools/langcheck.mjs"], minutes: 240 },
    { name: "desktopcheck", what: "the packaged game: play, save, close, reopen", cannot: noDesktop, run: [node, "tools/desktopcheck.mjs", "--no-build"], minutes: 20 },
    { name: "timingcheck", what: "the same result at 30, 60, 120 and 144 frames a second", needs: "built", run: [node, "tools/timingcheck.mjs"], minutes: 30 },
    { name: "shadercheck", what: "nothing left to compile once an event has begun", needs: "built", run: [node, "tools/shadercheck.mjs"], minutes: 40 },
    { name: "firstlaunch", what: "a first evening: title to running in under 30 seconds", needs: "built", run: [node, "tools/firstlaunch.mjs"], minutes: 10 },
    { name: "numbercheck", what: "every event says how much you missed by", needs: "built", run: [node, "tools/numbercheck.mjs"], minutes: 10 },
    { name: "partycheck", what: "every event with a party", needs: "built", run: [node, "tools/partycheck.mjs"], minutes: 20 },
    { name: "democheck", what: "the demo, played, and carried into the full game", needs: "built", run: [node, "tools/democheck.mjs"], minutes: 30 },
    { name: "filmcheck", what: "replays and highlights saved as films that open", needs: "built", run: [node, "tools/filmcheck.mjs"], minutes: 20 },
    { name: "bloopercheck", what: "every way of going wrong: seen, heard, commented on and replayed", needs: "built", run: [node, "tools/bloopercheck.mjs"], minutes: 25 },
    { name: "memorycheck", what: "36 events and 27 quits without a leak", needs: "built", run: [node, "tools/memorycheck.mjs"], minutes: 45 },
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

const steps = STEPS.filter((s) => (only ? only.includes(s.name) : !(quick && (s.needs || s.cannot))) && !skip.includes(s.name));
const results = [];
let site = null;
let dev = null;
const started = Date.now();
try {
    for (const step of steps) {
        const cannot = step.cannot?.();
        if (cannot) {
            results.push({ ...step, state: "skip", seconds: 0, why: cannot });
            console.log(`${step.name} ... not run: ${cannot}`);
            continue;
        }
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

const LABEL = { pass: "pass", fixed: "pass (was a known defect: drop its `known` mark)", FAIL: "FAIL", known: "known defect, due in ", skip: "NOT RUN: " };
console.log(`\n${"check".padEnd(15)}${"what it covers".padEnd(38)}${"time".padStart(7)}  result`);
console.log("-".repeat(78));
for (const r of results) console.log(`${r.name.padEnd(15)}${r.what.padEnd(38)}${`${r.seconds.toFixed(0)} s`.padStart(7)}  ${LABEL[r.state]}${r.state === "known" ? r.known : (r.why ?? "")}`);
console.log("-".repeat(78));
const failed = results.filter((r) => r.state === "FAIL").length;
console.log(`${results.length} checks, ${failed} failed, ${results.filter((r) => r.state === "known").length} known defects, ${results.filter((r) => r.state === "skip").length} not run, ${((Date.now() - started) / 60000).toFixed(1)} minutes`);
process.exit(failed ? 1 : 0);
