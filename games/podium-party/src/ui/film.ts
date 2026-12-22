import { Film } from "../game/film";
import type { Game } from "../game/game";
import { stageInfo, type StageId } from "../game/types";
import { platform } from "../platform";
import "./film.css";
import { ICONS } from "./icons";
import { bar } from "./parts";
import { t } from "../text/t";

/**
 * "Save the replay", on the board that has just shown the result. It is filmed as it plays, so it
 * takes as long as it lasts; then the board comes back.
 */
export function filmReplay(game: Game, id: StageId, back: () => void): HTMLElement | null {
    const clip = game.reel.of(id);
    if (!clip) return null;
    return button(game, t("Save the replay"), stageInfo(id).name, clip.req.title, () => game.replay.again(clip), back);
}

/** "Save the highlights", on the last board of a Games or a party night. */
export function filmReel(game: Game, back: () => void): HTMLElement | null {
    if (!game.reel.size) return null;
    return button(game, t("Save the highlights"), "highlights", t("The highlights"), () => game.reel.run(game, 6), () => {
        game.enterMenus();
        game.mood.set("night", 0);
        game.audio.playMusic("finale");
        back();
        game.ui.fadeIn();
    });
}

function button(game: Game, label: string, name: string, title: string, play: () => Promise<void>, back: () => void): HTMLElement | null {
    if (!Film.kind || !game.save.data.settings.replays) return null;
    const b = bar(
        label,
        async () => {
            if (b.dataset.saved) return platform.showFilm?.();
            game.ui.show(null);
            game.audio.playMusic(null);
            game.audio.playBand("highlights");
            let said = t("Stopped. Nothing was saved");
            try {
                const where = await game.film.shoot(name, title, play);
                if (where) {
                    said = t("Saved to {where}", { where });
                    b.dataset.saved = "yes";
                    b.lastElementChild!.textContent = t(platform.showFilm ? "Show the file" : "Saved");
                    if (!platform.showFilm) b.disabled = true;
                }
            } catch (e) {
                game.log.report("A film", e);
                said = t("That could not be saved. The game is fine; the film is not");
            }
            game.audio.playBand(null);
            back();
            game.ui.toast(said, 4200);
        },
        { icon: ICONS.film, slim: true }
    );
    b.classList.add("film-bar");
    return b;
}
