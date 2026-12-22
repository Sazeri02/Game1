import { shortName } from "../game/nations";
import { rivalById } from "../game/rivals";
import type { Game } from "../game/game";
import { KINDS, WAYS, progress, unlockById, type Unlock } from "../game/unlocks";
import { t, tn } from "../text/t";
import { h } from "./dom";
import { ICONS, icon } from "./icons";
import { chip } from "./parts";

/** "Polka dots, unlocked. Kit" on a results board. */
export function unlockRow(u: Unlock): HTMLElement {
    return h("div", { class: "unlock" }, icon(ICONS.star, "ico star"), h("span", {}, t("{thing} unlocked", { thing: t(u.name) })), h("small", {}, t(KINDS[u.kind])));
}

/** What to do to get it. */
export function wayTo(u: Unlock): string {
    return tn(u.need, ...WAYS[u.track], { rival: u.from ? shortName(rivalById(u.from)!.name) : "" });
}

/**
 * A row of things to choose between. `earned` names the unlock a choice waits for (game/unlocks.ts):
 * until then it is shown with its padlock on, and pressing it says what it is for and how far off it is.
 */
export function choiceRow<T extends string>(game: Game, o: { items: readonly T[]; on: (v: T) => boolean; set: (v: T) => void; label: (v: T) => string; earned?: (v: T) => string | null }): HTMLElement {
    const row = h("div", { class: "option-row" });
    const render = () => {
        row.replaceChildren(...o.items.map((it) => {
            const id = o.earned?.(it) ?? null;
            const shut = id && !game.save.unlocked(id) ? unlockById(id)! : null;
            const c = chip(o.label(it), o.on(it), () => {
                if (shut) {
                    game.audio.bad();
                    const n = progress(game.save.data, shut);
                    return game.ui.toast(n && shut.need > 1 ? t("{way} ({n} so far)", { way: wayTo(shut), n }) : wayTo(shut));
                }
                o.set(it);
                render();
            });
            if (shut) {
                c.classList.add("locked");
                c.replaceChildren(icon(ICONS.lock, "ico"), h("span", {}, o.label(it)));
            }
            return c;
        }));
    };
    render();
    return row;
}
