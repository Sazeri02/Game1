import { query } from "../debug";
import { BrowserStore, type Store } from "../game/store";
import { bridge, DesktopPlatform } from "./desktop";
import { download } from "./download";
import { MockServices } from "./mock";
import type { Services } from "./services";
import { t } from "../text/t";

export type WindowMode = "window" | "fullscreen";

/**
 * What the game asks of whatever it is running on. The browser answers here; the desktop build
 * answers through its bridge. Game code never asks which one it is, only what it can do.
 */
export interface Platform {
    readonly name: "web" | "desktop";
    /** Saves, and this machine's own settings. */
    readonly store: Store & { onFailed?: ((slot: string) => void) | null };
    /** The window modes a player may choose between. */
    readonly windowModes: readonly WindowMode[];
    /** How the window is now. */
    readonly window: WindowMode;
    /** Resolves with the mode the window ended up in. */
    setWindow(mode: WindowMode): Promise<WindowMode>;
    /** The window changed by some other road (F11, the system). */
    onWindow: ((mode: WindowMode) => void) | null;
    /** Turns display sync on or off; null where the page cannot. Takes effect at the next start. */
    readonly setSync: ((on: boolean) => void) | null;
    /** Closes the program; null where there is no desktop to go back to. */
    readonly quit: (() => void) | null;
    /** Shows the player the folder with the logs in it; null where there is none. */
    readonly openLogs: (() => void) | null;
    copy(text: string): Promise<boolean>;
    /** Puts a film where the player will find it, and resolves with the name of that place. */
    keepFilm(film: Blob, name: string): Promise<string>;
    /** Shows the last film in its folder; null where the page cannot. */
    readonly showFilm: (() => void) | null;
    /** Shows the full game's page in the shop. */
    openStore(): Promise<void>;
    /** Sends what the player wrote on the demo's form to the address in the build. Says whether it arrived. */
    sendFeedback(text: string): Promise<boolean>;
    /** What the player reads, best first, as a browser spells it. */
    readonly languages: readonly string[];
    /** Steam, or the stand-in, or nothing. */
    readonly services: Services | null;
    /** The service has opened something over the game, or closed it. */
    onOverlay: ((open: boolean) => void) | null;
    /** For the top of an error report. */
    readonly about: Record<string, string>;
}

export class WebPlatform implements Platform {
    public readonly name = "web";
    public readonly store: Platform["store"] = new BrowserStore();
    public readonly windowModes: readonly WindowMode[] = document.fullscreenEnabled ? ["window", "fullscreen"] : [];
    public readonly setSync = null;
    public readonly quit = null;
    public readonly openLogs = null;
    public readonly showFilm = null;
    public readonly services: Services | null = __PP_DEBUG__ && query("steam") ? new MockServices(query("steam") === "deck") : null;
    public readonly about = { Browser: navigator.userAgent };
    public readonly languages = navigator.languages;
    public onWindow: ((mode: WindowMode) => void) | null = null;
    public onOverlay: ((open: boolean) => void) | null = null;

    constructor() {
        document.addEventListener("fullscreenchange", () => this.onWindow?.(this.window));
    }

    public get window(): WindowMode {
        return document.fullscreenElement ? "fullscreen" : "window";
    }

    public async setWindow(mode: WindowMode): Promise<WindowMode> {
        try {
            if (mode === "window") {
                if (document.fullscreenElement) await document.exitFullscreen();
            } else if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        } catch {
            // the browser said no: the window stays as it is
        }
        return this.window;
    }

    public async openStore(): Promise<void> {
        if (!(await this.services?.store())) open(__PP_STORE__, "_blank", "noopener");
    }

    public async sendFeedback(text: string): Promise<boolean> {
        if (!__PP_FEEDBACK__) return false;
        // (no cookies, no referrer, and as plain text: nothing goes that is not on the form)
        return fetch(__PP_FEEDBACK__, { method: "POST", body: text, credentials: "omit", referrerPolicy: "no-referrer" }).then((r) => r.ok, () => false);
    }

    public async keepFilm(film: Blob, name: string): Promise<string> {
        download(film, name);
        return t("your downloads");
    }

    public async copy(text: string): Promise<boolean> {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            return false;
        }
    }
}

export const platform: Platform = bridge?.boot ? new DesktopPlatform(bridge) : new WebPlatform();
