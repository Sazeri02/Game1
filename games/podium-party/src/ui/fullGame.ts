import { REST } from "../game/edition";
import type { Game } from "../game/game";
import { flagDataUrl, nationByCode } from "../game/nations";
import { EVENT_INFOS, EVENT_ORDER, formatValue } from "../game/types";
import { platform } from "../platform";
import { feedback } from "./feedback";
import { ICONS, icon } from "./icons";
import { bar, capital, number, pageTitle } from "./parts";
import { portrait } from "./portrait";
import { mainMenu, medalDots } from "./screens";
import { h } from "./ui";
import "./fullGame.css";

// Only in the demo's build.

const list = (words: readonly string[]) => `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

const MORE: readonly [keyof typeof ICONS, string, string][] = [
    ["grid", `${capital(number(REST.length))} more events`, `${capital(list(REST))}.`],
    ["cup", "The whole Summer Games", "Every event and one medal table, from the afternoon until the floodlights are on."],
    ["paper", "The Season", "Ten weeks on the air, a rival to fall out with, and an invitation to be earned."],
    ["players", "A proper party night", "Seven events and all three rounds of the Half-time Show. A paddling pool is involved."],
    ["crossed", "The Rival Tour", "Best of three, against twelve people who remember the last time."],
    ["check", "Everything you did here", "Names, kit, marks and stars come with you."],
];

/** The last page of the demo (`end`), and a ticket on its main menu before that. */
export function fullGame(game: Game, end = false): void {
    const { save } = game;
    const p = save.profile(1);
    const m = save.data.medals;
    const wish = bar("Put it on your wishlist", () => void platform.openStore(), { icon: ICONS.star, primary: true });
    const back = () => mainMenu(game);
    const el = h(
        "div",
        { class: "programme full-game" },
        pageTitle(end ? "That was the demo" : "The full game", "What else is in the programme"),
        h(
            "div",
            { class: "fg" },
            h("ul", { class: "panel fg-more" }, ...MORE.map(([mark, head, text]) => h("li", {}, icon(ICONS[mark]), h("div", {}, h("strong", {}, head), h("p", {}, text))))),
            h(
                "div",
                { class: "panel fg-you" },
                h("h3", {}, "So far"),
                h("div", { class: "fg-who" }, portrait(p.appearance), h("div", {}, h("b", {}, p.name), h("span", {}, h("img", { class: "flag", src: flagDataUrl(nationByCode(p.nation)), alt: "" }), nationByCode(p.nation).name), medalDots(m.gold, m.silver, m.bronze))),
                h(
                    "dl",
                    {},
                    ...EVENT_ORDER.flatMap((id) => {
                        const best = save.data.personalBests[id];
                        const stars = save.data.notes[id]?.length ?? 0;
                        return [h("dt", {}, EVENT_INFOS[id].name), h("dd", {}, best === undefined ? "Not yet" : formatValue(EVENT_INFOS[id], best), h("i", { "aria-label": `${stars} of 3 stars` }, ...[0, 1, 2].map((i) => h("span", { class: i < stars ? "lit" : "" }, "★"))))];
                    })
                )
            )
        ),
        h("div", { class: "row actions" }, bar(end ? "Keep playing" : "Back", back, { icon: end ? ICONS.play : ICONS.back, slim: true }), bar("Tell us what you thought", () => feedback(game, () => fullGame(game, end)), { icon: ICONS.paper, slim: true }), wish)
    );
    game.ui.show(el, { onBack: back, focus: wish });
}
