import { BrowserStore, type Store } from "./store";

/**
 * The game's own notebook of things that went wrong. It stays on the player's machine: nothing is
 * ever sent. "Copy details" puts it on the clipboard for a bug report.
 */
export interface LogEntry {
    at: string;
    /** what the game was doing ("Javelin Throw, the script") */
    where: string;
    message: string;
    stack?: string;
    /** the same thing again */
    times?: number;
}

const KEY = "podium-party-log";
const KEEP = 40;

export class ErrorLog {
    public readonly entries: LogEntry[] = [];
    /** What the report should say about the machine and the game. */
    public describe: () => Record<string, string> = () => ({});

    constructor(private readonly _store: Store = new BrowserStore()) {
        try {
            const old = JSON.parse(_store.read(KEY) ?? "[]") as LogEntry[];
            if (Array.isArray(old)) this.entries.push(...old.filter((e) => e && typeof e.message === "string").slice(-KEEP));
        } catch {
            // no notebook, or a torn page: start a new one
        }
    }

    public report(where: string, error: unknown): LogEntry {
        const e = error instanceof Error ? error : new Error(String(error));
        console.error(`[${where}]`, e);
        const last = this.entries[this.entries.length - 1];
        if (last && last.where === where && last.message === e.message) {
            last.times = (last.times ?? 1) + 1;
            // an error in a per-frame update can come sixty times a second: write it down now and then
            if (last.times % 60 === 2) this._write();
            return last;
        }
        const entry: LogEntry = { at: new Date().toISOString(), where, message: e.message, stack: e.stack?.split("\n").slice(0, 12).join("\n") };
        this.entries.push(entry);
        while (this.entries.length > KEEP) this.entries.shift();
        this._write();
        return entry;
    }

    private _write(): void {
        // (if it cannot be written, it is still in memory)
        this._store.write(KEY, JSON.stringify(this.entries));
    }

    /** The whole report as text. */
    public text(): string {
        // (the log is for whoever mends the game: from here on, not to be translated)
        const head = Object.entries({ Game: `Podium Party ${__PP_VERSION__}`, Written: new Date().toISOString(), ...this.describe() }).map(([k, v]) => `${k}: ${v}`);
        const body = this.entries
            .slice()
            .reverse()
            .map((e) => `${e.at}  ${e.where}${e.times ? `  (${e.times} times)` : ""}\n${e.message}${e.stack ? `\n${e.stack}` : ""}`);
        return [...head, "", body.length ? body.join("\n\n") : "Nothing has gone wrong yet."].join("\n");
        // to here
    }
}
