// The one window: where it was, how it was, and nothing white on the way in.
import { BrowserWindow, nativeTheme, screen } from "electron";
import { fileURLToPath } from "node:url";
import { ORIGIN } from "./page.mjs";

const INK = "#1f1a2e";
const FILE = "window.json";
const LEAST = { width: 960, height: 600 };

/** Is enough of it on a screen that still exists to be got hold of? */
const reachable = (b) => screen.getAllDisplays().some(({ workArea: a }) => {
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return w > 200 && h > 120;
});

/** Three quarters of a screen, in the middle of it. */
function placed(display) {
    const a = display.workArea;
    const width = Math.max(LEAST.width, Math.round(Math.min(a.width * 0.78, (a.height * 0.82 * 16) / 10)));
    const height = Math.max(LEAST.height, Math.round((width * 10) / 16));
    return { x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2), width, height };
}

/**
 * @param {{ files: import("./files.mjs").Files, preload: string, devTools: boolean, icon?: string }} o
 */
export function openWindow({ files, preload, devTools, icon }) {
    const old = files.read(FILE);
    const mode = old?.mode === "window" ? "window" : "fullscreen";
    const display = screen.getAllDisplays().find((d) => d.id === old?.display) ?? (old?.bounds && reachable(old.bounds) ? screen.getDisplayMatching(old.bounds) : screen.getPrimaryDisplay());
    const bounds = old?.bounds && reachable(old.bounds) ? old.bounds : placed(display);
    // until Chromium draws, a window is the colour of the system's theme: white, on most desks
    nativeTheme.themeSource = "dark";
    const win = new BrowserWindow({
        ...(mode === "fullscreen" ? { ...placed(display) } : bounds),
        minWidth: LEAST.width,
        minHeight: LEAST.height,
        fullscreen: mode === "fullscreen",
        fullscreenable: true,
        show: false,
        title: "Podium Party",
        backgroundColor: INK,
        autoHideMenuBar: true,
        ...(icon ? { icon } : {}),
        webPreferences: {
            preload,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            webSecurity: true,
            webviewTag: false,
            navigateOnDragDrop: false,
            spellcheck: false,
            devTools,
            // the crowd may cheer before anybody has clicked
            autoplayPolicy: "no-user-gesture-required",
            // pausing when out of sight is the game's decision, and the player's
            backgroundThrottling: false,
        },
    });
    win.removeMenu();
    if (mode === "window" && old?.maximised) win.maximize();

    let normal = bounds;
    let timer = null;
    const remember = () => {
        if (win.isDestroyed()) return;
        const full = win.isFullScreen();
        if (!full && !win.isMaximized() && !win.isMinimized()) normal = win.getBounds();
        clearTimeout(timer);
        timer = setTimeout(() => save(), 400);
    };
    const save = () => {
        clearTimeout(timer);
        if (win.isDestroyed()) return;
        files.keep(FILE, { mode: win.isFullScreen() ? "fullscreen" : "window", maximised: win.isMaximized(), bounds: normal, display: screen.getDisplayMatching(win.getBounds()).id });
    };
    for (const e of ["resize", "move", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) win.on(e, remember);
    win.on("close", save);

    // the first thing seen is the loading card, already drawn
    const shown = () => {
        if (win.isDestroyed() || win.isVisible()) return;
        // a window is on the desk for a moment before anything is drawn in it: let nobody see that
        win.setOpacity(0);
        win.show();
        win.webContents.executeJavaScript("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))").catch(() => {}).then(() => !win.isDestroyed() && win.setOpacity(1));
        setTimeout(() => !win.isDestroyed() && win.setOpacity(1), 600).unref();
    };
    win.once("ready-to-show", shown);
    setTimeout(shown, 4000).unref();

    const { webContents } = win;
    // this window shows this game, and nothing else can be opened from it
    webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const e of ["will-navigate", "will-redirect", "will-frame-navigate"]) {
        webContents.on(e, (event) => {
            if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault();
        });
    }
    webContents.on("will-attach-webview", (event) => event.preventDefault());
    // no zooming the page by accident, no browser shortcuts (reloading would lose a race)
    webContents.on("before-input-event", (event, input) => {
        const ctrl = input.control || input.meta;
        if (input.type === "keyDown" && ((ctrl && /^[rwpfgjusnt+=\-0]$/i.test(input.key)) || input.key === "F5" || input.key === "F7" || (!devTools && (input.key === "F12" || (ctrl && input.shift && /^[ijc]$/i.test(input.key)))))) event.preventDefault();
        // the two keys everybody knows
        if (input.type === "keyDown" && !input.isAutoRepeat && (input.key === "F11" || (input.alt && input.key === "Enter"))) {
            event.preventDefault();
            win.setFullScreen(!win.isFullScreen());
        }
    });
    return win;
}

export const setMode = (win, mode) => new Promise((done) => {
    const want = mode === "fullscreen";
    const said = () => done(win.isFullScreen() ? "fullscreen" : "window");
    if (win.isFullScreen() === want) return said();
    const after = setTimeout(said, 1500);
    win.once(want ? "enter-full-screen" : "leave-full-screen", () => (clearTimeout(after), setTimeout(said, 50)));
    win.setFullScreen(want);
});

export const here = (name) => fileURLToPath(new URL(name, import.meta.url));
