import { SEATS } from "../core/input";
import type { Game } from "../game/game";
import type { SaveData } from "../game/save";

/** Another career takes over from the one in play: an imported one, the demo's, or a new one. */
export function become(game: Game, data: SaveData): void {
    game.championship = null;
    game.partyNight = null;
    game.party = false;
    game.save.adopt(data);
    game.honours.refresh();
    for (const seat of SEATS) game.refreshPlayer(seat);
    game.freshEvening();
    game.applySettings();
}
