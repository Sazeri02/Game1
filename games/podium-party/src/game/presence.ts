import { platform } from "../platform";
import type { Game } from "./game";
import type { Competitor, EventId } from "./types";

/**
 * What friends read under the player's name. The words are Steam's to translate, from
 * docs/steam/rich-presence.vdf (written by tools/steamfiles.mjs); this only says which line, and
 * fills in the blanks.
 */
export function present(game: Game, id?: EventId, field: Competitor[] = []): void {
    const service = platform.services;
    if (!service) return;
    if (!id) return service.presence("#Menus");
    const event = `#Event_${id}`;
    const ch = game.championship;
    const rival = field.find((c) => c.tourOpponent);
    const humans = field.filter((c) => c.isPlayer).length;
    if (ch) service.presence("#Games", { event, n: String(ch.index + 1), of: String(ch.events.length) });
    else if (rival) service.presence("#Tour", { event, rival: rival.name });
    else if (field.some((c) => c.circuitGoal)) service.presence("#Circuit", { event });
    else if (humans > 1) service.presence("#Party", { event, players: String(humans) });
    else service.presence("#Quick", { event });
}
