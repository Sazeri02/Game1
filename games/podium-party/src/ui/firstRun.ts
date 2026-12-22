import type { Game } from "../game/game";
import { query } from "../debug";
import { bar, dialog } from "./parts";

/**
 * Said once, before anything has flashed. Camera flashes, fireworks and SHOWTIME are kept under three
 * flashes a second even at full strength (tools/flashcheck.mjs), but that is a guideline, not a promise.
 */
export function flashNote(game: Game, always = false): void {
    const save = game.save;
    // the harnesses step straight into the game unless they came to look at this
    const skip = __PP_DEBUG__ && query("notes") !== "1" && !!(query("manual") || query("bot"));
    if (!always && (skip || save.data.hints.includes("flashes") || game.ui.hasOverlay)) return;
    const choose = (full: boolean) => () => {
        save.data.hints.push("flashes");
        save.data.settings.flashes = full;
        game.applySettings();
        game.ui.overlay(null);
    };
    dialog(
        game,
        "Before the gates open",
        [
            "This game has flashing lights: camera flashes in the stands, fireworks and bright moments in the races. A very small number of people can have a seizure from lights like these, even with no history of it.",
            "If that might be you, or you would just rather not, turn them down. You can change your mind in Settings, Accessibility.",
        ],
        [bar("Turn them down", choose(false), { slim: true }), bar("Leave them on", choose(true), { primary: true, slim: true })],
        undefined
    );
}
