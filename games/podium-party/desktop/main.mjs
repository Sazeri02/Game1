// Podium Party on a PC. One window on the game, the player's files, and Steam where there is Steam.
import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell } from "electron";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { release as osRelease } from "node:os";
import { join } from "node:path";
import { Files } from "./files.mjs";
import { FILM, filmFolder } from "./films.mjs";
import { Log } from "./log.mjs";
import { claimScheme, ORIGIN, servePage } from "./page.mjs";
import { openSteam, steamConfig } from "./steam/index.mjs";
import { here, openWindow, setMode } from "./window.mjs";

const build = existsSync(here("build.json")) ? JSON.parse(readFileSync(here("build.json"), "utf8")) : { channel: "dev", version: app.getVersion() };
/** The demo is a program of its own, with a folder of its own. */
const DEMO = "Podium Party Demo";
const NAME = build.demo ? DEMO : "Podium Party";
/** What a release build will not do, whatever it is asked: the stand-in for Steam, developer tools, another folder. */
const release = build.channel === "release";
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;

// ---- before anything else is touched: where things are kept
app.setName(NAME);
const elsewhere = !release && (process.env.PODIUM_HOME || arg("home"));
const home = elsewhere || join(app.getPath("appData"), NAME);
app.setPath("userData", home);
// the engine's own caches live apart from the player's files, so the folder a person opens is theirs
app.setPath("sessionData", join(home, "engine"));
app.setPath("crashDumps", join(home, "logs", "crashes"));
const log = new Log(home);
const files = new Files(home, log.write);
log.write(`${NAME} ${build.version} (${build.channel}) starting: Electron ${process.versions.electron}, ${process.platform} ${osRelease()}`);
process.on("uncaughtException", (e) => log.write(`the shell: ${e.stack ?? e}`));
process.on("unhandledRejection", (e) => log.write(`the shell: ${e?.stack ?? e}`));

if (!app.requestSingleInstanceLock()) {
    // already playing: that window comes forward instead
    log.write("already running; closing this one");
    app.exit(0);
} else {
    // (Electron is only ready once this file has finished, so nothing here may wait for that)
    const early = await prepare();
    if (early) void app.whenReady().then(() => run(early));
}

/** What has to be settled before Electron starts its engine. Null: this copy is not wanted. */
async function prepare() {
    // (on Linux the bare window is the colour of the desk's theme; on Windows, see window.mjs)
    if (process.platform === "linux") process.env.GTK_THEME = "Adwaita:dark";
    // nobody attaches a debugger to a game that was bought
    if (release) for (const s of ["remote-debugging-port", "remote-debugging-pipe", "remote-allow-origins", "load-extension", "disable-web-security", "proxy-server"]) app.commandLine.removeSwitch(s);
    claimScheme();
    if (process.platform === "win32") app.setAppUserModelId(`com.podiumparty.summergames${build.demo ? ".demo" : ""}`);

    // ---- Steam comes first: it may want to start the game itself, and its overlay needs two switches early
    const config = steamConfig(here("."));
    const beside = app.isPackaged ? process.resourcesPath : here(".");
    const sdk = [join(beside, "steamworks")].find((d) => existsSync(join(d, "redistributable_bin"))) ?? null;
    const { steam, restarting } = await openSteam({ ...config, sdk, mock: !release && (process.env.PODIUM_STEAM === "mock" || arg("steam") === "mock"), root: home, log: log.write, release });
    if (restarting) {
        app.exit(0);
        return null;
    }
    if (steam?.name === "steam" && config.overlay && !process.argv.includes("--no-overlay")) {
        // the overlay draws over what the game's own process presents, so the drawing has to happen in it
        app.commandLine.appendSwitch("in-process-gpu");
        app.commandLine.appendSwitch("disable-direct-composition");
    }

    // ---- this computer's settings that have to be known before there is a window
    const machine = (() => {
        try {
            return JSON.parse(files.all()["podium-party-display-v1"] ?? "{}");
        } catch {
            return {};
        }
    })();
    if (machine.vsync === false) {
        app.commandLine.appendSwitch("disable-gpu-vsync");
        app.commandLine.appendSwitch("disable-frame-rate-limit");
    }
    // a laptop with two graphics chips should use the one that is there for games
    app.commandLine.appendSwitch("force_high_performance_gpu");
    app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling,MediaSessionService");
    // Chromium has errands of its own (dictionaries, clocks, lists). The game has none, so there is no way out at all
    app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
    app.commandLine.appendSwitch("no-proxy-server");
    return { steam, config };
}

/** What the demo left on this computer (or Steam Cloud brought here), for the full game to carry on from. */
function demoSave() {
    if (build.demo) return {};
    const slot = "podium-party-save-demo-v1";
    const file = join(elsewhere ? join(home, "demo") : join(app.getPath("appData"), DEMO), "saves", "save-demo-v1.json");
    try {
        return existsSync(file) ? { [slot]: readFileSync(file, "utf8").slice(0, 8 * 1024 * 1024) } : {};
    } catch (e) {
        log.write(`the demo's save: ${e.message}`);
        return {};
    }
}

/** The demo's form, once the player has pressed Send: to the one address in the build, and nowhere if it has none. */
async function sendFeedback(text) {
    if (!build.feedback || typeof text !== "string" || !text || text.length > 2000) return false;
    try {
        const r = await fetch(build.feedback, { method: "POST", body: text, headers: { "Content-Type": "text/plain;charset=UTF-8" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
        log.write(`feedback: ${r.status}`);
        return r.ok;
    } catch (e) {
        log.write(`feedback: ${e.message}`);
        return false;
    }
}

async function run({ steam, config }) {
    let win = null;
    let closing = false;
    /** The last film that was saved. */
    let film = null;
    const say = (name, value) => win && !win.isDestroyed() && win.webContents.send(name, value);

    // ---- what the page may ask. Only our page, in our window, and each answer checks what it was given
    const ours = (event) => !!win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && event.senderFrame.url.startsWith(`${ORIGIN}/`);
    const on = (name, fn) => ipcMain.on(name, (event, ...args) => (ours(event) ? fn(...args) : log.write(`refused ${name} from ${event.senderFrame?.url}`)));
    const answer = (name, fn) => ipcMain.handle(name, (event, ...args) => {
        if (!ours(event)) throw new Error("not ours");
        return fn(...args);
    });
    ipcMain.on("boot", (event) => {
        if (event.sender !== win?.webContents) return void (event.returnValue = null);
        event.returnValue = {
            version: build.version,
            channel: build.channel,
            platform: process.platform,
            slots: { ...demoSave(), ...files.all() },
            window: win?.isFullScreen() ? "fullscreen" : "window",
            home,
            languages: app.getPreferredSystemLanguages(),
            steam: steam && { name: steam.name, player: steam.player, language: steam.language, deck: steam.deck },
            shell: { Electron: process.versions.electron, Chromium: process.versions.chrome, System: `${process.platform} ${osRelease()}`, Steam: steam ? `${steam.name}, app ${config.appId}` : "not connected" },
        };
    });
    on("write", (slot, text) => {
        if (!files.write(slot, text)) say("failed", slot);
    });
    on("remove", (slot) => files.remove(slot));
    on("logs", () => void shell.openPath(join(home, "logs")));
    on("film", () => film && shell.showItemInFolder(film));
    on("store", () => build.store && void shell.openExternal(build.store));
    answer("feedback", (text) => sendFeedback(text));
    on("quit", () => win?.close());
    answer("window", async (mode) => setMode(win, mode === "fullscreen" ? "fullscreen" : "window"));
    answer("copy", (text) => clipboard.writeText(text.slice(0, 400_000)));

    // ---- Steam, one question at a time
    const word = (v, most = 64) => typeof v === "string" && v.length > 0 && v.length <= most && /^[\p{L}\p{N}\p{M} .,:;'’#%·()&+\-/_!?×°]*$/u.test(v);
    const number = (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 2 ** 31;
    const board = (b) => b && word(b.name) ? { name: b.name, lowest: !!b.lowest, time: !!b.time } : null;
    const QUESTIONS = {
        unlock: (id) => word(id) && steam.unlock(id),
        stat: (id, value) => word(id) && number(value) && steam.stat(id, value),
        presence: (status, tokens) => steam.presence(word(status) ? status : null, Object.fromEntries(Object.entries(tokens ?? {}).filter(([k, v]) => word(k) && word(v, 200)))),
        submit: (b, score, details) => board(b) && number(score) ? steam.submit(board(b), score, (Array.isArray(details) ? details : []).filter(number).slice(0, 64)) : null,
        scores: (b, which, count) => board(b) && ["top", "around", "friends"].includes(which) ? steam.scores(board(b), which, Math.min(50, Math.max(1, count | 0))) : null,
        keyboard: (r) => [r?.x, r?.y, r?.width, r?.height].every(number) && steam.keyboard(r),
        invite: () => steam.invite(),
        store: () => (config.fullAppId ? steam.store(config.fullAppId) : false),
        ...(steam?.pretend ? { pretend: (open) => steam.pretend(!!open) } : {}),
    };
    answer("steam", (what, args) => (steam && Object.hasOwn(QUESTIONS, what) && Array.isArray(args) ? QUESTIONS[what](...args) : null));
    if (steam) {
        steam.onOverlay((open) => say("overlay", open));
        setInterval(() => steam.tick(), 100).unref();
    }

    // ---- nothing on the page needs the network, a camera, a microphone or your whereabouts
    const ses = session.defaultSession;
    ses.setSpellCheckerEnabled(false);
    if (process.platform !== "darwin") ses.setSpellCheckerLanguages([]);
    ses.setPermissionRequestHandler((_wc, permission, done) => done(permission === "fullscreen" || permission === "clipboard-sanitized-write"));
    ses.setPermissionCheckHandler((_wc, permission) => permission === "fullscreen" || permission === "clipboard-sanitized-write");
    ses.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(podium|data|blob|devtools):/.test(details.url) }));
    ses.on("will-download", (_e, item) => {
        // the only file the game hands over is a save, a picture or a film the player asked for
        if (!item.getURL().startsWith("blob:podium://")) return item.cancel();
        // a film goes straight in the drawer: nobody wants a file dialog on a sofa
        const name = item.getFilename();
        if (!FILM.test(name)) return;
        const folder = elsewhere ? join(home, "films") : filmFolder(app.getPath("videos"));
        try {
            mkdirSync(folder, { recursive: true });
        } catch (e) {
            log.write(`films: ${e.message}`);
            item.cancel();
            return say("film", "");
        }
        film = join(folder, name);
        item.setSavePath(film);
        item.once("done", (_ev, state) => {
            log.write(`film: ${state}`);
            say("film", state === "completed" ? "your Videos folder, under Podium Party" : "");
        });
    });
    servePage(here("game"), log.write);

    win = openWindow({ files, preload: here("bridge.cjs"), devTools: !release, icon: existsSync(here("icon.png")) ? here("icon.png") : undefined });
    win.on("enter-full-screen", () => say("window", "fullscreen"));
    win.on("leave-full-screen", () => say("window", "window"));
    app.on("second-instance", () => {
        if (win.isMinimized()) win.restore();
        win.focus();
    });
    win.on("close", (event) => {
        // files are written as they are asked for; this lets the last thing said on the page arrive first
        if (closing) return;
        closing = true;
        event.preventDefault();
        say("closing");
        setTimeout(() => {
            steam?.presence(null, {});
            steam?.close();
            log.write("closed");
            win.destroy();
            app.quit();
        }, 120);
    });
    app.on("window-all-closed", () => app.quit());

    // ---- when the page itself goes down
    let falls = 0;
    win.webContents.on("render-process-gone", async (_e, why) => {
        if (closing || why.reason === "clean-exit") return;
        log.write(`the game stopped: ${why.reason} (${why.exitCode})`);
        falls++;
        for (;;) {
            const { response } = await dialog.showMessageBox(win, {
                type: "error",
                title: NAME,
                message: "Podium Party has stopped",
                detail: "Your progress is safe up to the last event you finished. Nothing has been sent to anybody. If this keeps happening, copy the details and send them to us.",
                buttons: ["Start again", "Copy details", "Close"],
                defaultId: 0,
                cancelId: 2,
                noLink: true,
            });
            if (response !== 1) {
                if (response === 0 && falls < 4) win.webContents.reload();
                else win.close();
                return;
            }
            clipboard.writeText(log.recent.join("\n"));
        }
    });
    app.on("child-process-gone", (_e, why) => {
        if (why.reason !== "clean-exit") log.write(`a helper stopped: ${why.type}, ${why.reason} (${why.exitCode})`);
    });
    win.webContents.on("console-message", ({ level, message }) => {
        if (level === "error") log.write(`the page: ${message.slice(0, 2000)}`);
    });
    const page = `${ORIGIN}/index.html${!release && arg("query") ? `?${arg("query")}` : ""}`;
    await win.loadURL(page).catch((e) => log.write(`the page would not load: ${e.message}`));
}
