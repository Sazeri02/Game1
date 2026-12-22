import type { Game } from "../game/game";
import { EVENT_INFOS, EVENT_ORDER, formatValue } from "../game/types";
import { become } from "./career";
import { ICONS } from "./icons";
import { bar, dialog, number } from "./parts";

/** Asked once, before anything has been done here: this person has already played the demo. */
export function carryOver(game: Game): boolean {
    const { save } = game;
    if (save.data.career.events || save.data.hints.includes("demo") || save.locked || game.ui.hasOverlay) return false;
    const demo = save.fromDemo();
    if (!demo) return false;
    const done = (toast: string) => {
        save.data.hints.push("demo");
        save.write();
        game.ui.overlay(null);
        game.front();
        if (toast) game.ui.toast(toast, 3200);
    };
    const { gold, silver, bronze } = demo.medals;
    const medals = gold + silver + bronze;
    const stars = Object.values(demo.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
    const best = EVENT_ORDER.filter((id) => demo.personalBests[id] !== undefined).map((id) => `${formatValue(EVENT_INFOS[id], demo.personalBests[id]!)}${EVENT_INFOS[id].unit === "time" ? " s" : ""} in the ${EVENT_INFOS[id].name}`)[0];
    const had = [medals && `${number(medals)} ${medals === 1 ? "medal" : "medals"}`, stars && `${number(stars)} ${stars === 1 ? "star" : "stars"}`, best].filter(Boolean);
    dialog(
        game,
        `Back for the rest, ${demo.profile.name}?`,
        [had.length ? `The demo still has your ${had.slice(0, -1).join(", ")}${had.length > 1 ? " and " : ""}${had[had.length - 1]}.` : "The demo still has your kit.", "Names, kit, marks, stars and settings can all come with you."],
        [bar("Bring it all", () => (become(game, demo), done("Welcome back. The rest of the programme is through there")), { icon: ICONS.check, primary: true, slim: true }), bar("Start fresh", () => done(""), { slim: true })],
        () => done("")
    );
    return true;
}
