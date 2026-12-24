import type { Store } from "../game/store";
import { download } from "./download";
import type { Platform, WindowMode } from ".";
import type { Board, Placing, Services } from "./services";

/** What desktop/bridge.cjs puts on the page. */
interface Bridge {
    boot: {
        version: string;
        channel: string;
        platform: string;
        slots: Record<string, string>;
        window: WindowMode;
        home: string;
        /** what the computer speaks, best first ("de-DE"): the page would only say what its browser was built with */
        languages?: string[];
        steam: { name: "steam" | "mock"; player: string; language: string; deck: boolean } | null;
        shell: Record<string, string>;
    } | null;
    write(slot: string, text: string): void;
    remove(slot: string): void;
    setWindow(mode: WindowMode): Promise<WindowMode>;
    copy(text: string): Promise<void>;
    openLogs(): void;
    showFilm(): void;
    storePage(): void;
    feedback(text: string): Promise<boolean>;
    quit(): void;
    steam(what: string, ...args: unknown[]): Promise<unknown>;
    on(name: "overlay" | "window" | "failed" | "film" | "closing", fn: (value: never) => void): void;
}

export const bridge = (window as unknown as { podiumDesktop?: Bridge }).podiumDesktop;

/** Files in the player's own folder. They were all read before the page began, and are written behind it. */
class FileStore implements Store {
    private readonly _slots: Map<string, string>;
    /** A file could not be written (a full disk, a folder that says no). */
    public onFailed: ((slot: string) => void) | null = null;

    constructor(private readonly _bridge: Bridge) {
        this._slots = new Map(Object.entries(_bridge.boot?.slots ?? {}));
        _bridge.on("failed", (slot: string) => this.onFailed?.(slot));
    }

    public read(slot: string): string | null {
        return this._slots.get(slot) ?? null;
    }

    public write(slot: string, text: string): boolean {
        // the same thing again is not worth a disk's time
        if (this._slots.get(slot) === text) return true;
        this._slots.set(slot, text);
        this._bridge.write(slot, text);
        return true;
    }

    public remove(slot: string): void {
        this._slots.delete(slot);
        this._bridge.remove(slot);
    }

    public slots(): string[] {
        return [...this._slots.keys()];
    }
}

class SteamServices implements Services {
    public readonly name: "steam" | "mock";
    public readonly player: string;
    public readonly language: string;
    public readonly deck: boolean;

    constructor(private readonly _bridge: Bridge, who: NonNullable<NonNullable<Bridge["boot"]>["steam"]>) {
        this.name = who.name;
        this.player = who.player;
        this.language = who.language;
        this.deck = who.deck;
    }

    /** Asks, and shrugs if there is no answer: nothing in the game waits on Steam. */
    private _ask<T>(what: string, ...args: unknown[]): Promise<T | null> {
        return this._bridge.steam(what, ...args).then(
            (v) => v as T,
            () => null
        );
    }

    public unlock(id: string): void {
        void this._ask("unlock", id);
    }

    public stat(id: string, value: number): void {
        void this._ask("stat", id, value);
    }

    public presence(status: string | null, tokens: Record<string, string> = {}): void {
        void this._ask("presence", status, tokens);
    }

    public submit(board: Board, score: number, details: number[] = []): Promise<{ rank: number; before: number; improved: boolean } | null> {
        return this._ask("submit", board, score, details);
    }

    public scores(board: Board, which: "top" | "around" | "friends", count: number): Promise<Placing[] | null> {
        return this._ask("scores", board, which, count);
    }

    public async keyboard(field: DOMRect): Promise<boolean> {
        const k = devicePixelRatio;
        return !!(await this._ask("keyboard", { x: Math.round(field.x * k), y: Math.round(field.y * k), width: Math.round(field.width * k), height: Math.round(field.height * k) }));
    }

    public async store(): Promise<boolean> {
        return !!(await this._ask("store"));
    }

    public async invite(): Promise<boolean> {
        return !!(await this._ask("invite"));
    }
}

export class DesktopPlatform implements Platform {
    public readonly name = "desktop";
    public readonly store: FileStore;
    public readonly windowModes: readonly WindowMode[] = ["fullscreen", "window"];
    public readonly setSync = () => {};
    public readonly services: Services | null;
    public readonly about: Record<string, string>;
    public readonly languages: readonly string[];
    public onWindow: ((mode: WindowMode) => void) | null = null;
    public onOverlay: ((open: boolean) => void) | null = null;

    constructor(private readonly _bridge: Bridge) {
        const boot = _bridge.boot!;
        this.store = new FileStore(_bridge);
        this.services = boot.steam ? new SteamServices(_bridge, boot.steam) : null;
        this.about = boot.shell;
        this.languages = boot.languages ?? navigator.languages;
        this.window = boot.window;
        _bridge.on("window", (mode: WindowMode) => ((this.window = mode), this.onWindow?.(mode)));
        _bridge.on("overlay", (open: boolean) => this.onOverlay?.(open));
    }

    public window: WindowMode;

    public setWindow(mode: WindowMode): Promise<WindowMode> {
        return this._bridge.setWindow(mode);
    }

    public readonly quit = () => this._bridge.quit();
    public readonly openLogs = () => this._bridge.openLogs();
    public readonly showFilm = () => this._bridge.showFilm();

    public async openStore(): Promise<void> {
        if (!(await this.services?.store())) this._bridge.storePage();
    }

    /** The shell has the address, and it is the only one it will write to. */
    public sendFeedback(text: string): Promise<boolean> {
        return this._bridge.feedback(text).catch(() => false);
    }

    /** The shell knows a film by its name, and files it without asking. */
    public keepFilm(film: Blob, name: string): Promise<string> {
        return new Promise((done, fail) => {
            this._bridge.on("film", (where: string) => (where ? done(where) : fail(new Error("the film could not be written"))));
            download(film, name);
        });
    }

    public async copy(text: string): Promise<boolean> {
        await this._bridge.copy(text);
        return true;
    }
}
