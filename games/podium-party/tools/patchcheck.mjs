// A new version put in over an old one, the way Steam does it: what was earned in the old one is there
// in the new one, a Summer Games left half-way goes on, and if the new one has to be taken back again
// the old one can still read the save. For rehearsing a fix (docs/steam/launch/patching.md).
//   node tools/patchcheck.mjs --from folder/of/the/old/build --to folder/of/the/new/build
// Both are Linux builds with the test hooks in: node desktop/package.mjs --platform linux --channel test --out folder
// It also says how much of the new one a player would have to download (Steam sends files in pieces of 1 MB).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, chownSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { chromium } from "playwright-core";
import { driver, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? resolve(args[args.indexOf(`--${name}`) + 1]) : null);
const [from, to] = [opt("from"), opt("to")];
if (!from || !to || process.platform !== "linux") throw new Error("node tools/patchcheck.mjs --from old --to new, on Linux");
const { check, done } = scorer();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asRoot = process.getuid?.() === 0;
const NOBODY = 65534;

// ---- how much there is to download
const PIECE = 1 << 20;
const files = (dir, at = dir) => readdirSync(at).flatMap((f) => { const p = join(at, f); return statSync(p).isDirectory() ? files(dir, p) : [relative(dir, p)]; });
const pieces = (path) => { const all = readFileSync(path); return Array.from({ length: Math.ceil(all.length / PIECE) }, (_, i) => { const p = all.subarray(i * PIECE, (i + 1) * PIECE); return [createHash("sha1").update(p).digest("hex"), p.length]; }); };
const had = new Set(files(from).flatMap((f) => pieces(join(from, f)).map(([h]) => h)));
let [whole, fresh] = [0, 0];
for (const f of files(to)) for (const [h, n] of pieces(join(to, f))) ((whole += n), had.has(h) || (fresh += n));
console.log(`  the whole game is ${(whole / 1e6).toFixed(0)} MB, and this update is ${(fresh / 1e6).toFixed(1)} MB of it before Steam packs it`);

// ---- one person's computer
const home = mkdtempSync(join(tmpdir(), "pp-patch-"));
if (asRoot) chownSync(home, NOBODY, NOBODY);
const display = `:${90 + Math.floor(Math.random() * 400)}`;
const running = new Set([spawn("Xvfb", [display, "-screen", "0", "1280x800x24"], { stdio: "ignore" })]);
process.on("exit", () => { for (const p of running) p.kill("SIGKILL"); rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
await sleep(800);
const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function start(dir) {
    // (the helper that builds the sandbox has to belong to root)
    if (asRoot) (chownSync(join(dir, "chrome-sandbox"), 0, 0), chmodSync(join(dir, "chrome-sandbox"), 0o4755));
    const port = await freePort();
    const flags = [`--remote-debugging-port=${port}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", `--home=${home}`, "--query=manual=1&bot=1&quality=low"];
    const exe = join(dir, "podium-party");
    const [cmd, first] = asRoot ? ["setpriv", [`--reuid=${NOBODY}`, `--regid=${NOBODY}`, "--clear-groups", exe]] : [exe, []];
    const child = spawn(cmd, [...first, ...flags], { env: { PATH: process.env.PATH, DISPLAY: display, HOME: home, XDG_CONFIG_HOME: join(home, "config"), XDG_CACHE_HOME: join(home, "cache"), PODIUM_STEAM: "mock" }, stdio: ["ignore", "pipe", "pipe"] });
    running.add(child);
    const app = { out: "", exit: null, errors: [] };
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (app.out += d));
    app.ended = new Promise((r) => child.on("exit", (code) => ((app.exit = code ?? -1), running.delete(child), r(app.exit))));
    for (let i = 0; i < 120 && !app.browser; i++) {
        await sleep(250);
        if (app.exit !== null) throw new Error(`it closed itself: ${app.out.slice(-800)}`);
        app.browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
    }
    app.page = app.browser.contexts()[0].pages()[0] ?? (await app.browser.contexts()[0].waitForEvent("page"));
    app.page.on("pageerror", (e) => app.errors.push(e.message));
    await app.page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
    app.quit = async () => { await app.page.evaluate(() => window.podiumDesktop.quit()).catch(() => {}); return Promise.race([app.ended, sleep(15000).then(() => "still there")]); };
    return Object.assign(app, driver(app.page));
}
/** Plays an event through to its result, and gives the mark. */
const play = async (app, id) => {
    await app.page.evaluate((id) => { const w = window.__game; w.brisk = "all"; window.__ran = null; void w.runEvent(id, w.makeField(), { rain: false }).then((o) => ((window.__ran = o), window.__screens.results(w, o, { onContinue() {} }))); }, id);
    await app.until(() => window.__ran, { seconds: 500 });
    await app.step(1);
    await sleep(500);
    await app.page.evaluate(() => { const w = window.__game; w.endEvent(); w.enterMenus(); window.__screens.mainMenu(w); });
    return app.page.evaluate((id) => window.__game.save.pbs(1)[id], id);
};
const state = (app) => app.page.evaluate(() => { const d = window.__game.save.data; return { pbs: window.__game.save.pbs(1), events: d.career.events, honours: Object.keys(d.honours).sort(), name: d.profile.name, half: d.championship?.index ?? null, language: d.settings.language, notice: !!window.__game.save.notice }; });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- the old one
let app = await start(from);
await app.page.evaluate(() => { const g = window.__game; g.save.data.profile.name = "Old Hand"; g.save.data.settings.language = "de"; g.save.write(); });
const mark = await play(app, "sprint");
const left = await state(app);
check(mark > 5 && left.events === 1, `the old one: a 100 m in ${mark?.toFixed(2)}, ${left.honours.length} honours`);
check((await app.quit()) === 0 && !app.errors.length, `and it closes${app.errors.length ? `: ${app.errors[0]}` : ""}`);

// ---- the update
app = await start(to);
const found = await state(app);
check(same(left, found), `the new one finds all of it, and says nothing about it${same(left, found) ? "" : ` (${JSON.stringify(left)} and then ${JSON.stringify(found)})`}`);
const second = await play(app, "longJump");
check(second > 3, `and plays: a long jump of ${second?.toFixed(2)}`);
const after = await state(app);
check((await app.quit()) === 0 && !app.errors.length, `and it closes${app.errors.length ? `: ${app.errors[0]}` : ""}`);

// ---- and back again, if it has to be
app = await start(from);
const back = await state(app);
check(same(after, back), `put back to the old one, nothing is lost (${back.events} events, ${Object.keys(back.pbs).length} bests)`);
check((await play(app, "sprint")) <= mark, "and it plays on");
check((await app.quit()) === 0 && !app.errors.length, `and it closes${app.errors.length ? `: ${app.errors[0]}` : ""}`);
done();
