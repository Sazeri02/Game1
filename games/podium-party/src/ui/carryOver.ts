import type { Game } from "../game/game";
import { EVENT_INFOS, EVENT_ORDER, formatValue } from "../game/types";
import { become } from "./career";
import { ICONS } from "./icons";
import { bar, dialog, list, number } from "./parts";
import { t, tn } from "../text/t";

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
    const best = EVENT_ORDER.filter((id) => demo.personalBests[id] !== undefined).map((id) => t(EVENT_INFOS[id].unit === "time" ? "{mark} s in the {event}" : "{mark} in the {event}", { mark: formatValue(EVENT_INFOS[id], demo.personalBests[id]!), event: EVENT_INFOS[id].name }))[0];
    const had = [medals && tn(medals, "one medal", "{number} medals", { number: number(medals) }), stars && tn(stars, "one star", "{number} stars", { number: number(stars) }), best].filter((x): x is string => !!x);
    dialog(
        game,
        t("Back for the rest, {name}?", { name: demo.profile.name }),
        [had.length ? t("The demo still has your {list}.", { list: list(had) }) : t("The demo still has your kit."), t("Names, kit, marks, stars and settings can all come with you.")],
        [bar(t("Bring it all"), () => (become(game, demo), done(t("Welcome back. The rest of the programme is through there"))), { icon: ICONS.check, primary: true, slim: true }), bar(t("Start fresh"), () => done(""), { slim: true })],
        () => done("")
    );
    return true;
}
