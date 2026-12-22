import type { Game } from "../game/game";
import { query } from "../debug";
import { bar, dialog } from "./parts";
import { t } from "../text/t";

/** Nothing on record: this is somebody's first evening. */
export function newcomer(game: Game): boolean {
    const { hints, personalBests, medals, games } = game.save.data;
    // the harnesses step straight into the menus unless they came to look at this
    if (__PP_DEBUG__ && query("first") !== "1" && (query("manual") || query("bot"))) return false;
    return !hints.includes("debut") && !games && !Object.keys(personalBests).length && !(medals.gold + medals.silver + medals.bronze);
}

/**
 * Said once, before anything has flashed. Camera flashes, fireworks and SHOWTIME are kept under three
 * flashes a second even at full strength (tools/flashcheck.mjs), but that is a guideline, not a promise.
 */
export function flashNote(game: Game, always = false, then?: () => void): void {
    const save = game.save;
    // the harnesses step straight into the game unless they came to look at this
    const skip = __PP_DEBUG__ && query("notes") !== "1" && !!(query("manual") || query("bot"));
    if (!always && (skip || save.data.hints.includes("flashes") || game.ui.hasOverlay)) return;
    const choose = (full: boolean) => () => {
        save.data.hints.push("flashes");
        save.data.settings.flashes = full;
        game.applySettings();
        game.ui.overlay(null);
        then?.();
    };
    dialog(
        game,
        t("Before the gates open"),
        [
            t("This game has flashing lights: camera flashes in the stands, fireworks and bright moments in the races. A very small number of people can have a seizure from lights like these, even with no history of it."),
            t("If that might be you, or you would just rather not, turn them down. You can change your mind in Settings, Accessibility."),
        ],
        [bar(t("Turn them down"), choose(false), { slim: true }), bar(t("Leave them on"), choose(true), { primary: true, slim: true })],
        undefined
    );
}
