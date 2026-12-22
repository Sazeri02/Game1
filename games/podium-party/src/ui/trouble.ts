import type { Game } from "../game/game";
import type { SaveNotice } from "../game/save";
import { platform } from "../platform";
import { ICONS } from "./icons";
import { bar, dialog, list } from "./parts";
import { h } from "./ui";
import { t, tn } from "../text/t";

// What the game says when something has gone wrong: once, briefly, and with a way on.

/** Puts the log on the clipboard; if the browser will not have it, shows it to be copied by hand. */
export async function copyLog(game: Game): Promise<void> {
    const text = game.log.text();
    if (await platform.copy(text)) game.ui.toast(t("Copied. Paste it into your message to us"), 3200);
    else {
        const box = h("textarea", { class: "log-text", readonly: true, "aria-label": t("The log") }, text);
        dialog(game, t("The log"), [t("Select it all and copy it."), box], [bar(t("Done"), () => game.ui.overlay(null), { icon: ICONS.check, primary: true, slim: true })], () => game.ui.overlay(null));
        box.select();
    }
}

/** An event broke down. The player is already back at a menu; this goes over it. */
export function brokeDown(game: Game, again?: () => void): void {
    const close = () => game.ui.overlay(null);
    const copy = bar(t("Copy details"), () => void copyLog(game), { slim: true });
    const on = bar(t("Carry on"), close, { primary: !again, slim: true });
    const replay = again && bar(t("Play it again"), () => (close(), again()), { icon: ICONS.retry, primary: true, slim: true });
    dialog(
        game,
        t("That one fell over"),
        [
            t("Something went wrong and the event was stopped. That was us, not you."),
            game.championship ? t("Your Games is safe, and this event is still to come.") : game.partyNight ? t("The score so far is safe, and this one is still to come.") : t("Your medals, records and stars are safe."),
        ],
        [copy, on, ...(replay ? [replay] : [])],
        close
    );
}

/** Nothing but errors, frame after frame: a clean start is the only honest offer. */
export function cannotCarryOn(game: Game): void {
    dialog(
        game,
        t("We have lost the picture"),
        [t("Something keeps going wrong and the game cannot carry on. Your progress is saved up to the last result.")],
        [bar(t("Copy details"), () => void copyLog(game), { slim: true }), bar(t("Start again"), () => location.reload(), { icon: ICONS.retry, primary: true, slim: true })]
    );
}

/** What happened to the save on the way in, in plain words. */
function saveWords(n: SaveNotice): [string, string[]] {
    switch (n.kind) {
        case "recovered":
            return [t("We found your spare"), [t("Your save was damaged, so we have restored the previous copy. At most, your last result is missing."), t("The damaged file has been kept, in case it can be mended.")]];
        case "repaired":
            return [t("We mended your save"), [tn(n.what.length, "Part of your save could not be read, so {what} had to be reset. Everything else is as you left it.", "Parts of your save could not be read, so {what} had to be reset. Everything else is as you left it.", { what: list(n.what) }), t("The original file has been kept.")]];
        case "lost":
            return [t("Your save could not be read"), [t("It is damaged, and there was no spare copy to go back to. This is a fresh start, and we are sorry about it."), t("The damaged file has been kept. If you have an exported copy, bring it in from Settings, under Game.")]];
        case "newer":
            return [t("Your save is from the future"), [t("It was made by a newer version of the game, so we have left it alone. You can play, but nothing will be saved until you update.")]];
        case "unwritable":
            return [t("We cannot save"), [t("This computer would not let us write your progress. Its storage may be full. You can play on, but export your save from Settings before you leave.")]];
    }
}

/** Tells the player, once, what happened to their save. Goes over the first menu. */
export function saveNotice(game: Game): void {
    const n = game.save.notice;
    if (!n || game.ui.hasOverlay) return;
    game.save.notice = null;
    const [title, words] = saveWords(n);
    const close = () => game.ui.overlay(null);
    dialog(game, title, words, [bar(t("Right you are"), close, { icon: ICONS.check, primary: true, slim: true })], close);
}
