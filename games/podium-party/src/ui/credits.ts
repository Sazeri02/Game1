import type { Game } from "../game/game";
import { backBar, bar, pageTitle } from "./parts";
import { h } from "./ui";
import "./credits.css";

/** The name the game is published under. Until there is one, the credits simply do not mention it. */
export const STUDIO = "";

interface Part {
    name: string;
    licence: string;
}

const thanks = (what: string, who: string, line: string) => h("div", { class: "thanks" }, h("dt", {}, what), h("dd", {}, h("strong", {}, who), h("span", {}, line)));

/** Who and what the game is made of. The list at the foot is written by the build, from what is in it. */
export function credits(game: Game, back: () => void): void {
    const list = h("ul", { class: "parts" });
    void fetch("./notices.json")
        .then((r) => r.json() as Promise<Part[]>)
        .then((parts) => list.replaceChildren(...parts.map((p) => h("li", {}, p.name, h("small", {}, p.licence)))))
        .catch(() => list.replaceChildren(h("li", {}, "The list is in THIRD_PARTY_NOTICES.txt, beside the game.")));
    const el = h(
        "div",
        { class: "programme settings credits" },
        pageTitle("Credits"),
        h(
            "div",
            { class: "panel" },
            h(
                "div",
                { class: "set-body", tabindex: 0, "data-nav": true, "data-scroll": true },
                h(
                    "dl",
                    {},
                    STUDIO ? thanks("A game by", STUDIO, "Thank you for playing it.") : null,
                    thanks("In the booth", "Ray and Babs", "As themselves. Neither has been understood since 1971."),
                    thanks("On the day", "The whole field", "Every athlete is made up. If you think you know one of them, they would like to hear from you."),
                    thanks("Pictures and sound", "Drawn, built and played by the game itself", "No scans, no samples, no stock crowd. Even the band is arithmetic."),
                    thanks("The engine", "Babylon.js", "And everybody who has worked on it."),
                    thanks("The lettering", "Barlow, by Jeremy Tribby, and Doto, by Óliver Lalan", "Used under the SIL Open Font License.")
                ),
                h("h2", {}, "In this copy of the game"),
                list
            ),
            h("div", { class: "set-foot" }, backBar(back), bar("Read the licences", () => void licences(game, () => credits(game, back)), { slim: true }), h("span", { class: "hint" }, `Version ${__PP_VERSION__}`))
        )
    );
    game.ui.show(el, { onBack: back });
}

async function licences(game: Game, back: () => void): Promise<void> {
    const text = await fetch("./THIRD_PARTY_NOTICES.txt").then((r) => r.text()).catch(() => "");
    const page = h("pre", { class: "licence-text", tabindex: 0, "data-nav": true, "data-scroll": true }, text || "They are in THIRD_PARTY_NOTICES.txt, beside the game.");
    const el = h("div", { class: "programme settings credits" }, pageTitle("Licences"), h("div", { class: "panel" }, page, h("div", { class: "set-foot" }, backBar(back), h("span", { class: "hint" }, "Up and down turn the pages."))));
    game.ui.show(el, { onBack: back, focus: page });
}
