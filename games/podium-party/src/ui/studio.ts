import { REQUESTS, type Request } from "../core/band";
import { BROADCASTS, type Broadcast } from "../engine/look";
import type { Story } from "../game/commentary";
import type { Game } from "../game/game";
import { STORIES } from "../game/commentary";
import { UNLOCKS, got, unlockById } from "../game/unlocks";
import { t } from "../text/t";
import { HANDOUTS, type Handout } from "../world/crowd";
import { h } from "./dom";
import { ICONS } from "./icons";
import { bar } from "./parts";
import { choiceRow } from "./unlocks";

/** The studio: how the whole programme looks and sounds. Everything here is earned, and shown at once. */
export function studio(game: Game, onDone: () => void): void {
    const save = game.save;
    const s = save.data.studio;
    game.setAttractMode("orbit");
    const apply = () => {
        save.write();
        game.applyStudio();
    };
    const name = (id: string) => t(unlockById(id)!.name);
    const row = <T extends string>(items: readonly T[], key: "look" | "song" | "crowd", usual: string) =>
        choiceRow<T | "">(game, { items: ["", ...items], on: (v) => s[key] === v, set: (v) => ((s[key] = v), apply()), label: (v) => (v ? name(v) : usual), earned: (v) => v || null });
    const have = UNLOCKS.filter((u) => got(save.data, u)).length;
    const el = h(
        "div",
        { class: "editor studio" },
        h("div", { class: "panel" },
            h("div", { class: "editor-head", "data-sticky": true }, h("h1", {}, t("The studio"))),
            h("p", { class: "note" }, t("{n} of {all} things earned. None of them make anybody faster.", { n: have, all: UNLOCKS.length })),
            h("h3", {}, t("The picture")),
            row<Broadcast>(BROADCASTS, "look", t("As printed")),
            h("h3", {}, t("The band plays")),
            row<Request>(REQUESTS, "song", t("Sunset Circuit")),
            h("h3", {}, t("Given out at the gate")),
            row<Handout>(HANDOUTS, "crowd", t("Flags and scarves")),
            h("h3", {}, t("Ray and Babs talk about")),
            choiceRow<Story>(game, {
                items: Object.keys(STORIES) as Story[], on: (v) => s.booth.includes(v), label: name, earned: (v) => v,
                set: (v) => ((s.booth = s.booth.includes(v) ? s.booth.filter((x) => x !== v) : [...s.booth, v]), apply()),
            }),
            h("div", { class: "row editor-foot", "data-sticky": true }, bar(t("Done"), onDone, { icon: ICONS.check, primary: true }))));
    game.ui.show(el, { onBack: onDone, focus: el.querySelector(".chip.on, .chip.selected") as HTMLElement });
}
