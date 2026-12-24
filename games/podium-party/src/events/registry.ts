import type { Game } from "../game/game";
import { EVENT_INFOS, type Competitor, type EventId } from "../game/types";
import type { SportEvent } from "./base";
import { TrackRace } from "./trackRace";
import { LongJump } from "./longJump";
import { Javelin } from "./javelin";
import { Hammer } from "./hammer";
import { PoleVault } from "./poleVault";
import { Archery } from "./archery";
import { HighJump } from "./highJump";
import { Relay } from "./relay";
import { ClayShooting } from "./clayShooting";
import { Trampolining } from "./trampoline";
import { Weightlifting } from "./weightlifting";

/** Nobody needs the pool to reach the title, so it is not in the way of it. */
export const water = () => import("./water");
/** Nor the foam heads. */
export const halfTime = () => import("./halftime/show");

export async function createEvent(id: EventId, game: Game, field: Competitor[]): Promise<SportEvent> {
    const info = EVENT_INFOS[id];
    switch (id) {
        case "sprint":
            return new TrackRace(game, info, field, false);
        case "hurdles":
            return new TrackRace(game, info, field, true);
        case "longJump":
            return new LongJump(game, info, field);
        case "javelin":
            return new Javelin(game, info, field);
        case "hammer":
            return new Hammer(game, info, field);
        case "highJump":
            return new HighJump(game, info, field);
        case "trampoline":
            return new Trampolining(game, info, field);
        case "clays":
            return new ClayShooting(game, info, field);
        case "weightlifting":
            return new Weightlifting(game, info, field);
        case "poleVault":
            return new PoleVault(game, info, field);
        case "swim":
            return new (await water()).Swimming(game, info, field);
        case "dive":
            return new (await water()).Diving(game, info, field);
        case "archery":
            return new Archery(game, info, field);
        case "relay":
            return new Relay(game, info, field);
    }
}
