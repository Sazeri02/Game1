// The packaged game, started the way a player starts it (on Linux, under a virtual screen, with
// Chromium's sandbox on): it plays an event with the stand-in for Steam, saves, closes, and opens
// again with everything still there. Then it is asked for things it should refuse. The demo goes the
// same way first, and what is done in it is carried into the game.
//   node tools/desktopcheck.mjs [--no-build] [--shots dir]
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { driver, scorer } from "./lib/harness.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const desk = join(root, "desktop");
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const { check, done } = scorer();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asRoot = process.getuid?.() === 0;
const NOBODY = 65534;
if (process.platform !== "linux") throw new Error("this check starts the Linux package: run it on Linux");

const pack = (channel, edition = "full") => {
    if (!args.includes("--no-package")) execFileSync(process.execPath, [join(desk, "package.mjs"), "--platform", "linux", "--channel", channel, "--edition", edition, ...(args.includes("--no-build") ? ["--no-build"] : [])], { stdio: ["ignore", "ignore", "inherit"] });
    const dir = join(desk, "out", `${edition === "demo" ? "demo-" : ""}linux-x64${channel === "test" ? "-test" : ""}`);
    // the helper that builds the sandbox has to belong to root
    if (asRoot) (chownSync(join(dir, "chrome-sandbox"), 0, 0), chmodSync(join(dir, "chrome-sandbox"), 0o4755));
    return join(dir, edition === "demo" ? "podium-party-demo" : "podium-party");
};
const program = { test: pack("test"), release: pack("release"), demo: pack("test", "demo") };
const home = mkdtempSync(join(desk, "out", "home-"));
if (asRoot) chownSync(home, NOBODY, NOBODY);

// ---- a screen
const display = `:${90 + Math.floor(Math.random() * 400)}`;
const screen = spawn("Xvfb", [display, "-screen", "0", "1280x800x24"], { stdio: "ignore" });
const running = new Set([screen]);
process.on("exit", () => {
    for (const p of running) p.kill("SIGKILL");
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
await sleep(800);
const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/** Starts the program as an ordinary user would, and hands back its page. */
async function start({ channel = "test", query = "manual=1&bot=1&quality=low", env = {}, more = [], attach = true, at = home } = {}) {
    const port = await freePort();
    const flags = [`--remote-debugging-port=${port}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", `--home=${at}`, ...(query ? [`--query=${query}`] : []), ...more];
    const [cmd, first] = asRoot ? ["setpriv", [`--reuid=${NOBODY}`, `--regid=${NOBODY}`, "--clear-groups", program[channel]]] : [program[channel], []];
    const child = spawn(cmd, [...first, ...flags], { env: { PATH: process.env.PATH, DISPLAY: display, HOME: home, XDG_CONFIG_HOME: join(home, "config"), XDG_CACHE_HOME: join(home, "cache"), PODIUM_STEAM: "mock", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    running.add(child);
    const app = { child, port, out: "", exit: null, browser: null, page: null };
    child.stdout.on("data", (d) => (app.out += d));
    child.stderr.on("data", (d) => (app.out += d));
    app.ended = new Promise((r) => child.on("exit", (code) => ((app.exit = code ?? -1), running.delete(child), r(app.exit))));
    if (!attach) return app;
    for (let i = 0; i < 120 && !app.browser; i++) {
        await sleep(250);
        if (app.exit !== null) throw new Error(`it closed itself: ${app.out.slice(-800)}`);
        app.browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
    }
    // (this connection takes downloads for itself unless it is told not to)
    await (await app.browser.newBrowserCDPSession()).send("Browser.setDownloadBehavior", { behavior: "default" });
    app.page = app.browser.contexts()[0].pages()[0] ?? (await app.browser.contexts()[0].waitForEvent("page"));
    app.errors = [];
    app.page.on("pageerror", (e) => app.errors.push(e.message));
    await app.page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
    Object.assign(app, driver(app.page));
    return app;
}
const quit = async (app, how) => {
    await how();
    return Promise.race([app.ended, sleep(15000).then(() => "still there")]);
};
const shots = opt("shots", null);
if (shots) mkdirSync(shots, { recursive: true });
const shot = (app, name) => shots && app.page.screenshot({ path: join(shots, `${name}.png`) });
const saved = (name) => JSON.parse(readFileSync(join(home, name), "utf8"));

// ---- the demo, on this same computer, some weeks earlier
let before = null;
{
    const at = join(home, "demo");
    mkdirSync(at);
    if (asRoot) chownSync(at, NOBODY, NOBODY);
    const app = await start({ channel: "demo", at, env: { PODIUM_FULL_APP_ID: "480" } });
    const seen = await app.page.evaluate(() => {
        const g = window.__game;
        g.brisk = "all";
        g.save.data.profile.name = "Demo Player";
        void g.runEvent("sprint", g.makeField(), { rain: false }).then((o) => ((window.__ran = o), window.__screens.results(g, o, { onContinue() {} })));
        return { events: g.eventIds(), title: document.title };
    });
    check(seen.events.join(" ") === "sprint longJump archery", `the demo is packaged with ${seen.events.length} events`);
    await app.until(() => window.__ran, { seconds: 90 });
    await app.step(1);
    await sleep(300);
    const steam = saved("demo/mock-steam.json");
    before = await app.page.evaluate(() => window.__game.save.data.personalBests.sprint);
    check(before > 5 && before < 30 && Object.keys(steam.achievements).length === 0 && !!steam.boards.demo_sprint && !steam.boards.best_sprint, `its 100 m is run in ${before?.toFixed(2)} s and goes on a board of its own (${Object.keys(steam.boards).join(", ")}), and no honour is claimed`);
    await app.page.evaluate(() => window.__screens.fullGame(window.__game, true));
    await app.step(0.4);
    await shot(app, "demo-last-page");
    await app.press(/^Put it on your wishlist$/);
    await sleep(300);
    check(saved("demo/mock-steam.json").store === 480, "its wishlist button opens the full game's page in Steam");
    check(app.errors.length === 0, `no page errors${app.errors.length ? `: ${app.errors[0]}` : ""}`);
    check((await quit(app, () => app.page.evaluate(() => window.podiumDesktop.quit()).catch(() => {}))) === 0 && existsSync(join(at, "saves/save-demo-v1.json")), "it saves in its own folder, and closes");
}

// ---- the first start, filmed: is there ever a white window?
{
    const film = spawn("ffmpeg", ["-loglevel", "error", "-f", "x11grab", "-framerate", "30", "-video_size", "1280x800", "-i", display, "-t", "9", "-vf", "scale=160:100", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { stdio: ["ignore", "pipe", "ignore"] });
    const frames = [];
    film.stdout.on("data", (d) => frames.push(d));
    const filmed = new Promise((r) => film.on("close", r));
    await sleep(500);
    const app = await start();
    await filmed;
    const all = Buffer.concat(frames);
    const n = Math.floor(all.length / 16000);
    let most = 0;
    let lit = 0;
    for (let i = 0; i < n; i++) {
        const f = all.subarray(i * 16000, (i + 1) * 16000);
        most = Math.max(most, f.reduce((k, v) => k + (v > 240 ? 1 : 0), 0) / 16000);
        if (f.some((v) => v > 20)) lit++;
    }
    check(n > 150 && lit > 20 && most < 0.05, `no white flash on the way in (${n} frames, at most ${Math.round(most * 100)}% white)`);

    const ps = execFileSync("ps", ["-eo", "args"]).toString().split("\n").filter((l) => l.includes(program.test) && l.includes("--type=renderer"));
    check(ps.length > 0 && !ps.some((l) => /no-sandbox/.test(l)) && !app.out.includes("no-sandbox"), "the page runs in Chromium’s sandbox");
    const inside = await app.page.evaluate(() => ({
        node: typeof window.require + typeof window.process + typeof window.module + typeof window.Buffer,
        bridge: Object.keys(window.podiumDesktop).sort().join(" "),
        origin: location.origin,
        secure: isSecureContext,
    }));
    const asks = await app.text();
    check(/Back for the rest, Demo Player\?/i.test(asks) && asks.includes(before.toFixed(2)), "the full game has found what the demo left");
    await shot(app, "carry-over");
    await app.press(/^Start fresh$/);
    check(inside.node === "undefined".repeat(4), "the page has no Node in it");
    check(inside.origin === "podium://game" && inside.secure, `it is served at ${inside.origin}, not from a file`);
    check(inside.bridge === "boot copy feedback on openLogs quit remove setWindow showFilm steam storePage write", `and can ask for ${inside.bridge}`);

    // ---- things it should refuse
    const refused = await app.page.evaluate(async () => {
        const said = [];
        document.addEventListener("securitypolicyviolation", (e) => said.push(e.effectiveDirective));
        const s = document.createElement("script");
        s.textContent = "window.__inline = 1";
        document.head.append(s);
        // (from a timer: what the debugger runs itself is let off the policy)
        const evalRan = await new Promise((r) => setTimeout(() => { try { (0, eval)("1"); r(true); } catch { r(false); } }, 0));
        const net = await fetch("https://example.com/").then(() => "reached", () => "refused");
        const up = await fetch("podium://game/../../../../etc/passwd").then((r) => r.status, () => 0);
        const other = await fetch("podium://game/%2e%2e/main.mjs").then((r) => r.status, () => 0);
        const opened = window.open("https://example.com/");
        const slot = window.podiumDesktop;
        slot.write("../../outside", "x");
        slot.write("podium-party-../x", "x");
        await new Promise((r) => setTimeout(r, 200));
        return { inline: !!window.__inline, evalRan, net, up, other, opened: !!opened, said };
    });
    check(!refused.inline && !refused.evalRan, `no script but the game’s own (${refused.said.join(", ")})`);
    check(refused.net === "refused", "no way out to the network");
    check(refused.up === 404 && refused.other === 404, "nothing outside its own folder is served");
    check(!refused.opened, "no second window");
    await app.page.evaluate(() => { location.href = "https://example.com/"; });
    await sleep(700);
    check((await app.page.evaluate(() => location.origin)) === "podium://game", "and no leaving for another site");
    check(!readdirSync(home).some((f) => /outside|^x/.test(f)) && !existsSync(join(home, "../outside.json")), "a made-up file name writes nothing");

    // ---- one event, with Steam's stand-in listening
    await app.step(0.3);
    await shot(app, "title");
    if (await app.page.evaluate(() => window.__game.ui.hasOverlay)) await app.press(/understood|carry on|right you are|ok/i, 2);
    await app.page.evaluate(() => {
        const w = window.__game;
        window.__out = null;
        void w.runEvent("sprint", [w.playerCompetitor(), ...w.makeOpponents(7, 3)], { again: () => {} }).then((o) => { window.__out = o; window.__screens.results(w, o, { onContinue: () => { w.endEvent(); w.enterMenus(); window.__screens.mainMenu(w); } }); });
    });
    await app.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    await app.step(2);
    const mid = saved("mock-steam.json").presence;
    check(mid?.status === "#Quick" && mid.tokens.event === "sprint", `friends can see what they are playing (${JSON.stringify(mid)})`);
    await app.page.evaluate(() => window.podiumDesktop.steam("pretend", true));
    await sleep(300);
    check(await app.page.evaluate(() => window.__game._paused), "Steam’s overlay pauses the event");
    await shot(app, "overlay-pause");
    await app.page.evaluate(() => window.podiumDesktop.steam("pretend", false));
    await app.press(/^Resume$/);
    for (let t = 0; t < 200 && !(await app.page.evaluate(() => window.__out)); t++) {
        await app.page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
        await app.step(1);
    }
    await app.step(1);
    await sleep(400);
    await app.step(0.1);
    await shot(app, "results");
    const mark = await app.page.evaluate(() => window.__game.save.pbs(1).sprint);
    const steam = saved("mock-steam.json");
    check(mark > 5 && mark < 30, `the 100 m is run: ${mark?.toFixed(2)} s`);
    check(steam.achievements.FIRST_EVENT && steam.stats.events_finished === 1, `Steam hears of it: ${Object.keys(steam.achievements).join(", ")}`);
    check(steam.boards.best_sprint?.score === Math.round(mark * 1000), `and has the time on its board (${steam.boards.best_sprint?.score} ms)`);
    check(/in the world/i.test(await app.text()), "the results say where that puts them in the world");

    // ---- a film of it, straight into its own folder
    await app.press(/^Save the replay$/, 1);
    for (let t = 0; t < 900 && !(await app.page.evaluate(() => !window.__game.film.rolling && !!document.querySelector(".film-bar[data-saved]"))); t++) await app.page.evaluate(() => window.__game.advance(0.2, 1 / 30, true, true));
    const films = existsSync(join(home, "films")) ? readdirSync(join(home, "films")) : [];
    check(films.length === 1 && /^Podium Party 100m Dash .*\.(mp4|webm)$/.test(films[0]) && statSync(join(home, "films", films[0])).size > 50_000, `a replay is saved with no questions asked (${films.join(", ") || "nothing"})`);
    check((await app.labels()).includes("Show the file"), "and the board offers to show the file");
    await app.press(/^Continue$/);
    await app.page.evaluate(() => { window.__game.machine.use("medium"); window.__game.machine.write(); });
    const back = await app.page.evaluate(() => window.podiumDesktop.setWindow("window"));
    check(back === "window", "the window can be a window");
    await sleep(700);

    // ---- a second copy steps aside
    const second = await start({ attach: false });
    check((await Promise.race([second.ended, sleep(12000).then(() => "still there")])) === 0, "starting it twice brings the first one forward");
    check(app.exit === null, "which carries on");
    await app.page.evaluate(() => window.__screens.mainMenu(window.__game));
    await app.step(0.4);
    await shot(app, "menu");
    check((await app.labels()).includes("Quit"), "the main menu has a way out");
    check(app.errors.length === 0, `no page errors${app.errors.length ? `: ${app.errors[0]}` : ""}`);
    const code = await quit(app, () => app.press(/^Quit$/).catch(() => {}));
    check(code === 0, `Quit closes it (${code})`);
    check(saved("saves/save-v1.json").personalBests.sprint === mark, "the time is in saves/save-v1.json");
    check(statSync(join(home, "machine/display-v1.json")).size > 0 && !readFileSync(join(home, "saves/save-v1.json"), "utf8").includes('"resolution"'), "this screen’s own settings are in a file of their own");

    // ---- and again, this time with everything Chromium asks the network for written down
    const net = join(home, "net.json");
    const again = await start({ more: [`--log-net-log=${net}`] });
    const seen = await again.page.evaluate(() => ({ pb: window.__game.save.pbs(1).sprint, honours: Object.keys(window.__game.save.data.honours).length, window: window.podiumDesktop.boot.window, preset: window.__game.machine.data.preset, notice: window.__game.save.notice }));
    check(seen.pb === mark && seen.honours > 0 && !seen.notice, `opened again, the time is still ${seen.pb?.toFixed(2)} and ${seen.honours} honours are on the board`);
    // (the test itself is played at ?quality=low, so what was chosen is read from the file)
    const kept = saved("machine/display-v1.json");
    check(seen.window === "window" && kept.preset === "medium", `and it is still a window, on medium (${seen.window}, ${kept.preset})`);

    // a save from the browser version
    const web = await again.page.evaluate(() => {
        const w = window.__game;
        const text = JSON.parse(w.save.exportText());
        text.data.profile.name = "From The Web";
        text.data.medals.gold = 12;
        window.__screens.confirmImport(w, JSON.stringify(text));
        return document.querySelector(".dialog h2").textContent;
    });
    await again.press(/^Use this save$/);
    await sleep(200);
    check(/From The Web/.test(web) && saved("saves/save-v1.json").medals.gold === 12, "a save exported from the browser version is taken in");
    check(existsSync(join(home, "saves/save-before-import.json")), "and what it replaced is kept");

    // a week away from the wire: closed properly, so the whole list is there to read
    check((await quit(again, () => again.page.evaluate(() => window.podiumDesktop.quit()).catch(() => {}))) === 0, "it closes when the page asks");
    const asked = [...new Set([...readFileSync(net, "utf8").matchAll(/https?:\/\/[^"\s\\]+/g)].map((m) => m[0]))];
    check(existsSync(net) && asked.length === 0, `nothing in the engine asks the network for anything${asked.length ? `: ${asked.slice(0, 3).join(" ")}` : ""}`);
    const rough = await start();

    // ---- the page falls over: the program says so, and has written it down
    const logged = () => readFileSync(join(home, "logs/desktop.log"), "utf8");
    const cdp = await rough.browser.newBrowserCDPSession();
    void cdp.send("Browser.crash").catch(() => {});
    const died = await Promise.race([rough.ended, sleep(4000).then(() => null)]);
    check(died !== null, "(the program is brought down as roughly as can be)");
    writeFileSync(join(home, "saves/save-v1.json"), readFileSync(join(home, "saves/save-v1.json"), "utf8").slice(0, 900));
    const third = await start();
    const mended = await third.page.evaluate(() => ({ name: window.__game.save.data.profile.name, notice: window.__game.save.notice?.kind, title: document.querySelector(".dialog h2")?.textContent }));
    check(!!mended.title && /spare|found/i.test(mended.title), `a save torn in half is recovered from the spare (“${mended.title}”)`);
    check(readdirSync(join(home, "saves")).some((f) => f.startsWith("save-damaged-")), "and the damaged one is kept");
    const page = await third.page.context().newCDPSession(third.page);
    void page.send("Page.crash").catch(() => {});
    await sleep(2500);
    check(/the game stopped: crashed/.test(logged()), "a page that crashes is written in the log");
    third.child.kill("SIGKILL");
    await third.ended;
}

// ---- on a computer where the player says yes
{
    const at = join(home, "kept");
    mkdirSync(join(at, "demo/saves"), { recursive: true });
    copyFileSync(join(home, "demo/saves/save-demo-v1.json"), join(at, "demo/saves/save-demo-v1.json"));
    if (asRoot) execFileSync("chown", ["-R", `${NOBODY}:${NOBODY}`, at]);
    const app = await start({ at });
    await app.press(/^Bring it all$/);
    await sleep(400);
    const now = saved("kept/saves/save-v1.json");
    check(now.personalBests.sprint === before && now.profile.name === "Demo Player" && now.career.events === 1, `what was done in the demo is in the full game's own save (${now.personalBests.sprint?.toFixed(2)})`);
    check(!!saved("kept/mock-steam.json").achievements.FIRST_EVENT, "and Steam hears of the honour that goes with it");
    check(existsSync(join(at, "demo/saves/save-demo-v1.json")), "the demo still has its own");
    await quit(app, () => app.page.evaluate(() => window.podiumDesktop.quit()).catch(() => {}));
}

// ---- the release build: the same, with every way in shut
{
    const asar = execFileSync(process.execPath, [join(desk, "node_modules/@electron/asar/bin/asar.mjs"), "list", join(dirname(program.release), "resources/app.asar")]).toString();
    check(!/mock/.test(asar) && /steam\/real\.mjs/.test(asar), "the stand-in for Steam is not in it");
    const app = await start({ channel: "release", attach: false, env: { HOME: home } });
    await sleep(9000);
    const debug = await fetch(`http://127.0.0.1:${app.port}/json`).then(() => true, () => false);
    check(app.exit === null && !debug, "the release starts, and takes no debugger");
    const place = join(home, "config", "Podium Party");
    const text = existsSync(join(place, "logs/desktop.log")) ? readFileSync(join(place, "logs/desktop.log"), "utf8") : "";
    check(/\(release\) starting/.test(text) && /playing without it/.test(text), "plays without Steam where there is none, in the player’s own folder");
    check(!/stand-in/.test(text), "and cannot be told to use the stand-in");
    app.child.kill("SIGTERM");
    await Promise.race([app.ended, sleep(4000)]);
    // the Steam library itself is Valve's, and there is no Steam here: but everything up to it has to be in the box
    const lib = join(dirname(program.release), "resources/steamworks/redistributable_bin/linux64");
    if (!existsSync(lib)) {
        mkdirSync(lib, { recursive: true });
        copyFileSync(join(dirname(program.release), "libffmpeg.so"), join(lib, "libsteam_api.so"));
        const steam = await start({ channel: "release", attach: false, env: { PODIUM_APP_ID: "480", XDG_CONFIG_HOME: join(home, "steamless") } });
        await sleep(6000);
        const said = readFileSync(join(home, "steamless", "Podium Party", "logs/desktop.log"), "utf8");
        check(steam.exit === null && /SteamAPI/.test(said) && !/Cannot find module/.test(said) && /playing without it/.test(said), "the Steam library loads, finds no Steam, and the game goes on");
        steam.child.kill("SIGTERM");
        await Promise.race([steam.ended, sleep(4000)]);
        rmSync(join(dirname(program.release), "resources/steamworks"), { recursive: true });
    }
    const node = await new Promise((r) => {
        const p = spawn(program.release, ["-e", "console.log('I am Node')"], { env: { ELECTRON_RUN_AS_NODE: "1", PATH: process.env.PATH }, stdio: ["ignore", "pipe", "ignore"] });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        setTimeout(() => p.kill("SIGKILL"), 4000);
        p.on("close", () => r(out));
    });
    check(!/I am Node/.test(node), "nor turned into Node");
}
await done();
