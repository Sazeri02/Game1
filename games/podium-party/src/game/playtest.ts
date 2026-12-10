/**
 * Playtest log, on with `?playtest=1`: each human's deciding frame, field attempt and result, with
 * the input used last, goes to `localStorage["pp-playtest"]` and the console. A session with
 * newcomers then yields their fouls, missed cues and attempt-two changes without notes by hand.
 * Export in the console with `copy(localStorage["pp-playtest"])`; clear it with
 * `localStorage.removeItem("pp-playtest")`.
 */
const ON = new URLSearchParams(location.search).get("playtest") === "1";
const KEY = "pp-playtest";

export function playtest(row: Record<string, unknown>): void {
    if (!ON) return;
    const entry = { at: new Date().toISOString(), ...row };
    try {
        const log = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown[];
        log.push(entry);
        localStorage.setItem(KEY, JSON.stringify(log));
    } catch {
        // storage full or blocked: the console line below still has it
    }
    console.info("[playtest]", JSON.stringify(entry));
}
