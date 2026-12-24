import { HONOURS } from "../game/achievements";
import { BLOOPERS, BLOOPER_IDS } from "../game/bloopers";
import { possible } from "../game/circuitRules";
import type { Game } from "../game/game";
import { honourMark } from "../game/honours";
import { flagDataUrl, nationByCode, shortName } from "../game/nations";
import { LIST, TOTAL_STARS, TOTAL_TICKS } from "../game/notes";
import { UNLOCKS } from "../game/unlocks";
import { RIVALS } from "../game/rivals";
import { SEATS, type Seat } from "../core/input";
import { EVENT_INFOS, EVENT_ORDER, formatValue, type EventId, type EventInfo } from "../game/types";
import { platform } from "../platform";
import { eventBoard, toMark, type Placing } from "../platform/services";
import { quiet, region, shown, t, tr } from "../text/t";
import { ICONS, icon, pictogram } from "./icons";
import { backBar, bar, choice, helped, pageTitle, tabbed } from "./parts";
import { ghostOf, raceable } from "./ghosts";
import { medalDots, playQuick } from "./screens";
import { seatMark } from "./seat";
import { h } from "./ui";
import { asIs, rich } from "./dom";
import "./settings.css";
import "./records.css";

type Page = "marks" | "career" | "honours" | "bloopers" | "world";
type Which = "top" | "around" | "friends";

/** Where the mark to beat came from, before anyone in the game had beaten it. */
const SEED_LABEL: Record<EventInfo["seed"], string> = { world: tr("Real-world mark"), house: tr("House mark"), perfect: tr("A perfect score") };

let page: Page = "marks";
let event: EventId = "sprint";
let which: Which = "around";

/** The record book: marks, a career, the honours board and, where there is a Steam, the world. */
export function records(game: Game, back: () => void): void {
    const pages: Record<Page, () => (HTMLElement | null)[]> = {
        marks: () => [marks(game)],
        career: () => career(game),
        honours: () => [honours(game)],
        bloopers: () => [bloopers(game)],
        world: () => world(game, () => body.isConnected && page === "world"),
    };
    const { tabs, body, show } = tabbed<Page>([["marks", t("Marks")], ["career", t("Career")], ["honours", t("Honours")], ["bloopers", t("Bloopers")], ...(platform.services ? ([["world", t("World")]] as const) : [])], (to) => pages[(page = to)]());
    if (page === "world" && !platform.services) page = "marks";
    show(page);
    const el = h("div", { class: "programme settings records" }, pageTitle(t("Records")), h("div", { class: "panel" }, tabs, body, h("div", { class: "set-foot" }, backBar(back))));
    game.ui.show(el, { onBack: back, focus: tabs.querySelector<HTMLElement>(".selected") });
}

function marks(game: Game): HTMLElement {
    const { save } = game;
    // anyone who has ever set a mark on this sofa has a column
    const who = SEATS.filter((s) => s === 1 || Object.keys(save.pbs(s)).length > 0);
    const best = (id: EventId, who: Seat) => {
        const pb = save.pbs(who)[id];
        return h("td", {}, pb !== undefined ? h("span", { class: "num" }, formatValue(EVENT_INFOS[id], pb)) : h("span", { class: "hint" }, t("Not yet")));
    };
    return h(
        "table",
        { class: "ledger compact" },
        h("tr", {}, h("th", {}, ""), h("th", {}, t("Event")), h("th", {}, t("Game record")), ...who.map((s) => h("th", {}, who.length > 1 ? h("span", { class: "seat-head" }, seatMark(s), shortName(save.profile(s).name)) : t("Your best")))),
        ...EVENT_ORDER.map((id) => {
            const info = EVENT_INFOS[id];
            const rec = save.record(id);
            const holder = rec.name && rec.name !== "World Record" ? shortName(rec.name) : SEED_LABEL[info.seed];
            return h(
                "tr",
                {},
                h("td", { style: { width: "46px" } }, h("span", { class: "ico", style: { background: info.color } }, pictogram(id, "picto"))),
                h("td", {}, info.name),
                h("td", {}, h("span", { class: "num" }, formatValue(info, rec.value)), h("div", { class: "hint" }, rec.assist ? `${shown(holder)} · ${helped(rec.assist, quiet)}` : holder)),
                ...who.map((s) => best(id, s))
            );
        })
    );
}

function career(game: Game): (HTMLElement | null)[] {
    const { save } = game;
    const { medals: m, championships: c, circuit, tour } = save.data;
    const duel = save.duelTotal;
    const fact = (label: string, value: string | HTMLElement) => h("div", { class: "fact" }, h("span", {}, label), typeof value === "string" ? h("b", {}, value) : value);
    const met = RIVALS.map((r) => ({ r, ...(save.rivals(1)[r.id] ?? { w: 0, l: 0 }) })).filter((x) => x.w + x.l > 0);
    return [
        h(
            "div",
            { class: "facts" },
            fact(t("Medals"), medalDots(m.gold, m.silver, m.bronze)),
            fact(t("Summer Games won"), t("{n} of {of}", { n: c.won, of: c.played })),
            fact(t("Rivals beaten on tour"), t("{n} of {of}", { n: RIVALS.filter((r) => tour[r.id]).length, of: RIVALS.length })),
            fact(t("Best Sunset Circuit"), circuit.record ? t("{n} pts", { n: circuit.record }) : t("Not yet")),
            duel.p1 + duel.p2 > 0 ? fact(t("Duels for two"), `P1 ${duel.p1} – ${duel.p2} P2`) : null
        ),
        h(
            "div",
            { class: "star-track" },
            h("div", { class: "row", style: { gap: "10px" } }, h("strong", {}, t("Coach’s notes")), icon(ICONS.star, "ico star got"), h("span", { class: "num" }, t("{n} of {of}", { n: save.stars, of: TOTAL_STARS }))),
            h("div", { class: "track" }, ...UNLOCKS.filter((u) => u.track === "stars").map((u) => h("div", { class: `step${save.stars >= u.need ? " got" : ""}` }, h("div", { class: "n" }, String(u.need)), h("div", { class: "t" }, u.name))))
        ),
        EVENT_ORDER.some((id) => save.listed(id))
            ? h("div", { class: "star-track" },
                  h("div", { class: "row", style: { gap: "10px" } }, h("strong", {}, t("Babs’s list")), icon(ICONS.check, "ico star got"), h("span", { class: "num" }, t("{n} of {of}", { n: save.ticks, of: TOTAL_TICKS }))),
                  h("p", { class: "hint" }, t("For when the coach has nothing left to say. Next: {what}", { what: nextTick(game) })))
            : null,
        met.length
            ? h(
                  "div",
                  { class: "h2h-list", "aria-label": t("Head to head against your rivals") },
                  h("strong", {}, t("You against")),
                  ...met.map(({ r, w, l }) => h("span", { class: w > l ? "up" : w < l ? "down" : "" }, h("img", { class: "flag", src: flagDataUrl(nationByCode(r.nation)), alt: "" }), shortName(r.name), h("b", {}, `${w}–${l}`)))
              )
            : null,
    ];
}

/** The first thing on Babs's list that has not been done, in the first event it is open for. */
function nextTick(game: Game): string {
    for (const id of EVENT_ORDER) {
        const n = game.save.listed(id) && LIST[id].find((n) => !game.save.data.ticks[id]?.includes(n.id));
        if (n) return `${t("{name}: {what}", { name: EVENT_INFOS[id].name, what: n.text })}.`;
    }
    return t("nothing. She has put the pencil down.");
}

function honours(game: Game): HTMLElement {
    const board = game.save.data.honours;
    const date = (at: number) => new Date(at).toLocaleDateString(region(), { day: "numeric", month: "short", year: "numeric" });
    return h(
        "div",
        { class: "honours" },
        h("p", { class: "tally" }, ...rich(t("{count} on the board"), { count: h("b", {}, t("{n} of {of}", { n: game.honours.count, of: HONOURS.length })) })),
        h(
            "ul",
            {},
            ...HONOURS.map((a) =>
                // each one takes the focus, so a pad can read down the whole board
                h("li", { class: game.honours.has(a.id) ? "won" : "", "data-nav": true, tabindex: 0 }, honourMark(a), h("div", {}, h("strong", {}, a.name), h("span", {}, a.what), board[a.id] ? h("small", {}, date(board[a.id])) : null))
            )
        )
    );
}

/** Everything that has gone wrong so far, and how much is still to come. */
function bloopers(game: Game): HTMLElement {
    const seen = new Set(game.save.data.bloopers);
    return h(
        "div",
        { class: "honours bloopers" },
        h("p", { class: "tally" }, ...rich(t("{count} ways to go wrong, seen in person"), { count: h("b", {}, t("{n} of {of}", { n: game.save.bloopers, of: BLOOPER_IDS.length })) })),
        ...EVENT_ORDER.filter((id) => BLOOPER_IDS.some((b) => BLOOPERS[b].event === id)).map((id) =>
            h(
                "section",
                {},
                h("h3", {}, h("span", { class: "ico", style: { background: EVENT_INFOS[id].color } }, pictogram(id, "picto")), EVENT_INFOS[id].name),
                h(
                    "ul",
                    {},
                    ...BLOOPER_IDS.filter((b) => BLOOPERS[b].event === id).map((b) => {
                        const won = seen.has(b);
                        return h("li", { class: won ? "won" : "", "data-nav": true, tabindex: 0 }, icon(ICONS.blooper), h("div", {}, h("strong", {}, won ? BLOOPERS[b].name : t("Not yet")), h("span", {}, won ? BLOOPERS[b].what : t("Somebody will manage it."))));
                    })
                )
            )
        )
    );
}

function world(game: Game, still: () => boolean): (HTMLElement | null)[] {
    const service = platform.services!;
    const sheet = h("div", { class: "world-sheet", "aria-live": "polite" });
    const name = h("strong", {});
    let asked = 0;
    const ask = async () => {
        const info = EVENT_INFOS[event];
        const turn = ++asked;
        name.textContent = shown(info.name);
        sheet.replaceChildren(h("p", { class: "quiet" }, t("Ringing round for the results…")));
        const got = await service.scores(eventBoard(event, info.better === "low"), which, 10);
        if (turn !== asked || !still()) return;
        const sound = got?.filter((r) => possible(info.id, toMark(r.score))) ?? [];
        if (!got) sheet.replaceChildren(h("p", { class: "quiet" }, t("No answer from Steam. Your own marks are safe on the first page.")));
        // (nobody runs the hundred in four seconds: what cannot be done is not printed)
        else if (!sound.length) sheet.replaceChildren(h("p", { class: "quiet" }, which === "around" ? t("Set a mark here and we will tell you where it stands.") : t("Nobody has set a mark here yet. It could be you.")));
        else sheet.replaceChildren(h("table", { class: "ledger compact" }, ...sound.map((r) => place(game, r, info))));
    };
    const turn = (by: number) => {
        event = EVENT_ORDER[(EVENT_ORDER.indexOf(event) + by + EVENT_ORDER.length) % EVENT_ORDER.length];
        game.audio.blip();
        void ask();
    };
    const arrow = (by: number, label: string) => {
        const b = bar("", () => turn(by), { icon: by < 0 ? ICONS.back : ICONS.next, slim: true });
        b.setAttribute("aria-label", label);
        return b;
    };
    void ask();
    return [
        h("div", { class: "world-pick" }, arrow(-1, t("The event before")), name, arrow(1, t("The next event"))),
        choice<Which>(t("Show"), [["around", t("Around you")], ["top", t("The best")], ["friends", t("Friends")]], () => which, (v) => ((which = v), void ask())),
        sheet,
        h("p", { class: "hint" }, t("Marks set with wider timing or a slower clock stay in your own book.")),
    ];
}

function place(game: Game, r: Placing, info: EventInfo): HTMLElement {
    const g = ghostOf(info.id, r);
    const race = g && h("button", { class: "chip race", "data-nav": true, "aria-label": raceable(g), onclick: () => {
        game.players = 1;
        void playQuick(game, info.id, undefined, undefined, g);
    } }, h("span", {}, t("Race")));
    return h("tr", { class: r.me ? "player" : "" }, h("td", { class: "rk num" }, String(r.rank)), h("td", { class: "who", translate: "no" }, asIs(r.name)), h("td", { class: "num" }, formatValue(info, toMark(r.score))), g ? h("td", { class: "go" }, race) : null);
}
