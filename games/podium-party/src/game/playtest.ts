import { query } from "../debug";

/**
 * Playtest log, on with `?playtest=1`: each human's deciding frame, field attempt and result, with
 * the input used last, goes to `localStorage["pp-playtest"]` and the console. A session with
 * newcomers then yields their fouls, missed cues and attempt-two changes without notes by hand.
 * Phones have no console, so the main menu saves the log as a file and offers to clear it for the
 * next player (`savePlaytestLog`). `node tools/playtest-report.mjs <files>` summarises the files.
 */
export const PLAYTEST = __PP_DEBUG__ && query("playtest") === "1";
const KEY = "pp-playtest";

export function playtestRows(): unknown[] {
    try {
        return JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
    } catch {
        return [];
    }
}

/** Download the log as JSON, then ask whether to clear it before the next player. */
export function savePlaytestLog(): void {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(playtestRows(), null, 1)], { type: "application/json" }));
    a.download = `podium-playtest-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    // (only in a playtest’s build: not to be translated)
    if (confirm("Log saved. Clear it for the next player?")) localStorage.removeItem(KEY);
}

export function playtest(row: Record<string, unknown>): void {
    if (!PLAYTEST) return;
    const entry = { at: new Date().toISOString(), ...row };
    try {
        const log = playtestRows();
        log.push(entry);
        localStorage.setItem(KEY, JSON.stringify(log));
    } catch {
        // storage full or blocked: the console line below still has it
    }
    console.info("[playtest]", JSON.stringify(entry));
}
