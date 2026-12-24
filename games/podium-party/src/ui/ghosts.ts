import type { Game } from "../game/game";
import { GHOSTLY, markOf, nextUp, unpackGhost, type Ghost } from "../game/ghosts";
import { possible } from "../game/circuitRules";
import { EVENT_INFOS, formatValue, type EventId, type EventOutcome } from "../game/types";
import { platform } from "../platform";
import { eventBoard, toMark, type Placing } from "../platform/services";
import { t } from "../text/t";
import { h } from "./dom";
import { ICONS, icon } from "./icons";
import { chip } from "./parts";

/** Who is in the next lane in quick play. It lasts as long as the sitting does. */
type Who = "nobody" | "own" | "friend";
let who: Who = "nobody";

/** The race that came with somebody's mark on a board, if it is one that anybody could have run. */
export function ghostOf(id: EventId, r: Placing): Ghost | null {
    const mark = toMark(r.score);
    return possible(id, mark) ? unpackGhost(id, r.details.slice(2), mark, r.me ? null : r.name) : null;
}

/** A row for quick play: nobody, yourself, or a friend, in the events that have a lane to spare. */
export function ghostRow(game: Game): HTMLElement {
    const row = h("div", { class: "note who-plays ghost-row", role: "group", "aria-label": t("Ghost") });
    const options: [Who, string][] = [["nobody", t("Nobody")], ["own", t("Your best")]];
    if (platform.services) options.push(["friend", t("The next friend up")]);
    const render = () => row.replaceChildren(
        h("span", { class: "label" }, t("In the next lane")),
        ...options.map(([v, text]) => chip(text, who === v, () => {
            who = v;
            game.audio.blip();
            render();
            row.querySelector<HTMLElement>(".chip.selected")?.focus();
        })),
        h("span", { class: "hint" }, t("Sprint, hurdles and swimming: race a race that has been run"))
    );
    render();
    return row;
}

/** Finds whoever was asked for. Nothing, with a word about why, if there is nobody to find. */
export async function findGhost(game: Game, id: EventId): Promise<Ghost | null> {
    if (who === "nobody" || game.party || !GHOSTLY.includes(id)) return null;
    const own = game.save.ghost(id);
    if (who === "friend" && platform.services) {
        const info = EVENT_INFOS[id];
        const late = new Promise<null>((r) => setTimeout(() => r(null), 3000));
        const rows = await Promise.race([platform.services.scores(eventBoard(id, true), "friends", 50).catch(() => null), late]);
        const found = nextUp((rows ?? []).filter((r) => !r.me).map((r) => ghostOf(id, r)).filter((g): g is Ghost => !!g), info, game.save.pbs(1)[id]);
        if (found) return found;
        game.ui.toast(own ? t("No friend has run this yet, so it is you against you") : t("No friend has run this yet. Leave them something to chase"));
        return own;
    }
    if (!own) game.ui.toast(t("Run it once and there will be somebody to race: you"));
    return own;
}

/** How it went against whoever was not there. */
export function ghostLine(o: EventOutcome): HTMLElement | null {
    const me = o.playerRow;
    if (!o.ghost || !me) return null;
    const info = EVENT_INFOS[o.eventId];
    const { name, mark } = o.ghost;
    const by = Math.abs(me.value - mark).toFixed(2);
    const vars = { name: name ?? "", mark: formatValue(info, mark), by };
    const text = !isFinite(me.value)
        ? name ? t("{name}’s {mark} is still there to be chased", vars) : t("Your {mark} is still there to be chased", vars)
        : by === "0.00" ? t("A dead heat with somebody who was not there")
        : me.value < mark ? (name ? t("{name}’s {mark}, beaten by {by}", vars) : t("Your old best of {mark}, beaten by {by}", vars))
        : name ? t("{name}’s {mark} was {by} too good", vars) : t("Your best of {mark} was {by} too good", vars);
    return h("div", { class: `circuit-score ghost-line${me.value < mark ? " won" : ""}` }, icon(ICONS.stopwatch), text);
}

/** "Race" beside a mark that can be raced. */
export const raceable = (g: Ghost) => t("Race {name}", { name: g.name ?? t("yourself") }) + `, ${markOf(g).toFixed(2)}`;
