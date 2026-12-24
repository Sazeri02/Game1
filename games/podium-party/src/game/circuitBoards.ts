import type { Game } from "./game";
import { platform } from "../platform";
import type { Board, Placing } from "../platform/services";
import { t } from "../text/t";
import { asIs } from "../ui/dom";
import { h } from "../ui/dom";
import { ICONS, icon, pictogram } from "../ui/icons";
import { backBar, choice, pageTitle, tabbed } from "../ui/parts";
import { ROUTES, circuitPoints, honest, honestWeek, routeOf, unpackCard, weekScore, type CircuitSave } from "./circuitRules";
import { points, weekStrip } from "./circuit";
import "../ui/settings.css";
import "../ui/records.css";

// A board for every day and one for every week. The number that makes the routes is in the name, so
// that a copy of the game with different events in it never puts its scores beside ours.
const HOUSE = __PP_DEMO__ ? "demo" : "daily";
export const dayBoard = (day: number): Board => ({ name: `${HOUSE}_${ROUTES}_${day}`, lowest: false, time: false });
export const weekBoard = (week: number): Board => ({ name: `${HOUSE}_${ROUTES}_week_${week}`, lowest: false, time: false });

type Page = "today" | "week" | "mine";
type Which = "top" | "around" | "friends";
let page: Page = "today";
let which: Which = "friends";
const SHOWN = 8;

/** How everybody else got on: today, this week, and your own numbers. */
export function circuitBoards(game: Game, card: CircuitSave, back: () => void): void {
    const service = platform.services;
    const mine = () => {
        const fact = (label: string, value: string) => h("div", { class: "fact" }, h("span", {}, label), h("b", {}, value));
        return [
            h("div", { class: "facts" },
                fact(t("This week, best five days"), points(weekScore(card.week.days))),
                fact(t("Best circuit"), card.completed ? points(card.record) : "–"),
                fact(t("Circuits finished"), points(card.completed)),
                fact(t("Longest run of days"), String(card.streak.longest))),
            h("div", { class: "sc-weekbox" }, weekStrip(card)),
            h("p", { class: "hint" }, t("One missed day a time is let off. New events at midnight UTC.")),
        ];
    };
    const world = () => {
        const sheet = h("div", { class: "world-sheet", "aria-live": "polite" });
        let asked = 0;
        const quiet = (text: string) => sheet.replaceChildren(h("p", { class: "quiet" }, text));
        const ask = async () => {
            const turn = ++asked;
            const on = page;
            quiet(t("Ringing round for the results…"));
            const got = await service!.scores(on === "today" ? dayBoard(card.day) : weekBoard(card.week.id), which, SHOWN * 2);
            if (turn !== asked || on !== page || !body.isConnected) return;
            if (!got) return quiet(t("No answer from Steam. Your own scores are safe."));
            // (added up again from what came with it: a score that does not come out is not printed)
            const sound = got.filter((r) => (on === "today" ? honest(card.day, r.score, r.details) : honestWeek(card.week.id, r.score, r.details)));
            // (and the ones below it move up; among friends, it is the place among friends that matters)
            if (which !== "around") sound.forEach((r, i) => (r.rank = i + 1));
            if (!sound.length) return quiet(which === "around" ? t("Finish a circuit and we will tell you where it stands.") : t("Nobody has finished one yet. It could be you."));
            const at = Math.max(0, which === "around" ? Math.min(sound.length - SHOWN, sound.findIndex((r) => r.me) - SHOWN / 2) : 0);
            sheet.replaceChildren(h("table", { class: "ledger compact sc-table" }, ...sound.slice(at, at + SHOWN).map((r) => row(card.day, r, on === "today"))));
        };
        void ask();
        return [
            choice<Which>(t("Show"), [["friends", t("Friends")], ["around", t("Around you")], ["top", t("Everybody")]], () => which, (v) => ((which = v), void ask())),
            sheet,
            h("p", { class: "hint" }, page === "today" ? t("Circuits run with wider timing or a slower clock stay in your own book.") : t("The best five days out of seven. The week starts on Monday.")),
        ];
    };
    if (!service) page = "mine";
    const { tabs, body, show } = tabbed<Page>([...(service ? ([["today", t("Today")], ["week", t("This week")]] as const) : []), ["mine", t("Yours")]], (to) => ((page = to) === "mine" ? mine() : world()));
    show(page);
    const el = h("div", { class: "programme settings records sc-boards" }, pageTitle(t("Sunset Circuit")), h("div", { class: "panel" }, tabs, body, h("div", { class: "set-foot" }, backBar(back))));
    game.ui.show(el, { onBack: back, focus: tabs.querySelector<HTMLElement>(".selected") });
}

function row(day: number, r: Placing, today: boolean): HTMLElement {
    const legs = today ? unpackCard(r.details) : null;
    return h("tr", { class: r.me ? "player" : "" },
        h("td", { class: "rk num" }, String(r.rank)),
        h("td", { class: "who", translate: "no" }, asIs(r.name)),
        h("td", { class: "sc-legs" }, legs
            ? legs.map((l, i) => {
                const met = circuitPoints(day, i, l) > 0;
                return h("span", { class: met ? l.tier.toLowerCase() : "none" }, pictogram(routeOf(day).events[i], "picto"), met && l.boost ? h("b", {}, "×2") : null);
            })
            : h("span", { class: "sc-days" }, icon(ICONS.day), t("{n} of 7 days", { n: r.details.slice(0, 7).filter((n) => n > 0).length }))),
        h("td", { class: "num" }, points(r.score)));
}
