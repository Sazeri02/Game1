import type { Game } from "../game/game";
import { MOST, QUESTIONS, letter } from "../game/edition";
import { platform } from "../platform";
import { ICONS } from "./icons";
import { backBar, bar, chip, pageTitle } from "./parts";
import { h } from "./ui";
import { t } from "../text/t";

// Only in the demo's build, and only if somebody opens it. Nothing is asked for in the background and
// nothing goes that is not printed on the page: the preview is the message, letter for letter.

export function feedback(game: Game, back: () => void): void {
    const answers: (string | null)[] = QUESTIONS.map(() => null);
    const more = h("textarea", { class: "fb-more", "data-nav": true, rows: 2, maxlength: MOST, "aria-label": t("Anything else?"), placeholder: t("In your own words. No names, please.") });
    const preview = h("pre", { class: "fb-letter", "aria-live": "polite" });
    const text = () => letter(answers, more.value);
    const empty = () => !answers.some(Boolean) && !more.value.trim();
    const render = () => {
        preview.textContent = empty() ? t("Nothing yet.") : text();
        for (const b of [send, copy]) if (b) b.disabled = empty();
    };
    const thanks = (said: string) => {
        game.ui.toast(said, 3600);
        back();
    };
    const send = __PP_FEEDBACK__
        ? bar(t("Send it"), async () => {
            send!.disabled = true;
            if (await platform.sendFeedback(text())) return thanks(t("Thank you. It arrived"));
            game.ui.toast(t("It would not go. You can copy it instead"), 3600);
            render();
        }, { icon: ICONS.check, primary: true, slim: true })
        : null;
    const copy = bar(t("Copy it"), async () => ((await platform.copy(text())) ? thanks(__PP_FEEDBACK__ ? t("Copied") : t("Copied. Paste it to us on the game’s Steam page")) : game.ui.toast(t("It could not be copied here"), 3000)), { icon: ICONS.paper, primary: !send, slim: true });
    const row = ([q, options]: (typeof QUESTIONS)[number], i: number): HTMLElement => {
        const el = h("div", { class: "option-row", role: "group", "aria-label": q });
        const draw = () => el.replaceChildren(h("span", { class: "label" }, q), h("div", { class: "fb-chips" }, ...options.map((o) => chip(o, answers[i] === o, () => ((answers[i] = answers[i] === o ? null : o), draw(), el.querySelectorAll<HTMLElement>(".chip")[options.indexOf(o)].focus(), render())))));
        draw();
        return el;
    };
    more.addEventListener("input", render);
    const el = h(
        "div",
        { class: "programme settings feedback" },
        pageTitle(t("What did you think?")),
        h(
            "div",
            { class: "panel" },
            h("p", { class: "fb-say" }, t("{what} No name, no address, nothing about you or your computer. This box is all of it.", { what: send ? t("Nothing is sent unless you press Send.") : t("Nothing is sent from here: it is yours to paste where you like.") })),
            ...QUESTIONS.map(row),
            h("div", { class: "option-row" }, h("span", { class: "label" }, t("Anything else?")), more),
            preview,
            h("div", { class: "set-foot fb-foot" }, backBar(back), copy, send)
        )
    );
    render();
    game.ui.show(el, { onBack: back });
}
