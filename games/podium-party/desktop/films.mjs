// Where the player's films go: a folder of ours among their videos.
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The name of a film the game has made. Any other download asks the player where to put it. */
export const FILM = /^Podium Party [\p{L}\p{N} .-]{1,60} \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.(mp4|webm)$/u;

/** On a Steam Deck the program's own idea of "Videos" is inside Proton's folder, where nobody would ever find it. */
const DECK = "Z:\\home\\deck\\Videos";

export const filmFolder = (videos, deck = DECK) => join(process.platform === "win32" && existsSync(deck) ? deck : videos, "Podium Party");
