import { BrowserStore, type Store } from "../game/store";

export type WindowMode = "window" | "borderless" | "fullscreen";

/**
 * What the game asks of whatever it is running on. The browser answers here; the desktop build
 * answers through its bridge. Game code never asks which one it is, only what it can do.
 */
export interface Platform {
    readonly name: "web" | "desktop";
    /** Saves, and this machine's own settings. */
    readonly store: Store;
    /** The window modes a player may choose between. */
    readonly windowModes: readonly WindowMode[];
    /** Resolves with the mode the window ended up in. */
    setWindow(mode: WindowMode): Promise<WindowMode>;
    /** Turns display sync on or off; null where the page cannot. Takes effect at the next start. */
    readonly setSync: ((on: boolean) => void) | null;
    /** Closes the program; null where there is no desktop to go back to. */
    readonly quit: (() => void) | null;
}

export class WebPlatform implements Platform {
    public readonly name = "web";
    public readonly store: Store = new BrowserStore();
    public readonly windowModes: readonly WindowMode[] = document.fullscreenEnabled ? ["window", "fullscreen"] : [];
    public readonly setSync = null;
    public readonly quit = null;

    public async setWindow(mode: WindowMode): Promise<WindowMode> {
        try {
            if (mode === "window") {
                if (document.fullscreenElement) await document.exitFullscreen();
            } else if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        } catch {
            // the browser said no: the window stays as it is
        }
        return document.fullscreenElement ? "fullscreen" : "window";
    }
}

export const platform: Platform = new WebPlatform();
