import type { EventId } from "../game/types";

/** A leaderboard: whole numbers only, so times go up as milliseconds and distances as millimetres. */
export interface Board {
    name: string;
    /** the smallest number wins */
    lowest: boolean;
    /** the number is milliseconds */
    time: boolean;
}

export interface Placing {
    rank: number;
    name: string;
    score: number;
    me: boolean;
    details: number[];
}

/**
 * What a game service (Steam, or the stand-in) can do for the player. The game talks to this and to
 * nothing else, and there may not be one: everything here is something extra.
 */
export interface Services {
    readonly name: "steam" | "mock";
    /** the player's name there */
    readonly player: string;
    /** the language the player chose for the game there ("english") */
    readonly language: string;
    /** a Steam Deck, or another of Valve's own machines */
    readonly deck: boolean;
    unlock(id: string): void;
    stat(id: string, value: number): void;
    /** What friends see under the player's name. */
    presence(status: string | null, tokens?: Record<string, string>): void;
    submit(board: Board, score: number, details?: number[]): Promise<{ rank: number; before: number; improved: boolean } | null>;
    scores(board: Board, which: "top" | "around" | "friends", count: number): Promise<Placing[] | null>;
    /** Brings up the service's own keyboard over a text field; false if it has none to offer here. */
    keyboard(field: DOMRect): Promise<boolean>;
    /** Opens the full game's page over this one; false if it could not. */
    store(): Promise<boolean>;
    /** Invites a friend to play on this sofa from their own; false if it could not ask. */
    invite(): Promise<boolean>;
}

/** Each event's own leaderboard. The demo keeps to its own. */
export function eventBoard(id: EventId, lowest: boolean): Board {
    return { name: `${__PP_DEMO__ ? "demo" : "best"}_${id}`, lowest, time: lowest };
}

/** A mark as a board keeps it: seconds to milliseconds, metres to millimetres, points to thousandths. */
export const toScore = (mark: number) => Math.round(mark * 1000);
export const toMark = (score: number) => score / 1000;
