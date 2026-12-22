import { SEATS, type Seat } from "../core/input";
import { Vector3 } from "../engine/babylon";
import type { EveningLine } from "../game/evening";
import type { Game } from "../game/game";
import { flagDataUrl, shortName } from "../game/nations";
import { PartyNight } from "../game/partyNight";
import { HALF_TIME, stageInfo, type ShowOutcome, type StageId } from "../game/types";
import { caps } from "./glyphs";
import { filmReel, filmReplay } from "./film";
import { ICONS, icon } from "./icons";
import { joinScreen } from "./join";
import { backBar, bar, capital, dialog, number, pageTitle } from "./parts";
import { poster } from "./posters";
import { curtain, eventSelect, difficultyGroup, mainMenu, results, tallyMedals, ticket, wildTicket } from "./screens";
import { seatMark } from "./seat";
import { unlockRow } from "./unlocks";
import { h, lampDigits } from "./ui";
import "./partyNight.css";

const seats = (game: Game): readonly Seat[] => SEATS.slice(0, game.players);
const called = (game: Game, s: Seat): string => shortName(game.seatProfile(s).name);
/** "Player 2", "Player 1 and Player 3" */
const together = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]);

// ======================================================================================
// Tonight's score
// ======================================================================================

/** Party results: what tonight's score made of it, and for two players their duel over all time. */
export function eveningStrip(game: Game, of: StageId): HTMLElement {
    const night = game.tonight;
    const last = night.events[night.events.length - 1];
    const why = (l: EveningLine) =>
        ([l.show && `${l.show} from the show`, l.beaten && `${l.beaten} friends`, l.medal && `${l.medal} medal`, l.calls && `${l.calls} calls`].filter(Boolean).join(" + ") || "Nothing this time") + (l.double && l.points ? ", twice" : "");
    const d = game.players === 2 && of !== "halfTime" ? game.save.data.duel[of] : undefined;
    return h(
        "div",
        { class: "evening" },
        h("div", { class: "nh" }, night.events.length > 1 ? `This evening, after ${number(night.events.length)} events` : "This evening"),
        ...night.table().map(({ seat, points, place }) => {
            const l = last?.event === of ? last.lines.find((x) => x.seat === seat) : undefined;
            return h("div", { class: `ev-row${place === 1 && points ? " first" : ""}` }, seatMark(seat), h("span", { class: "nm" }, called(game, seat)), h("span", { class: "why" }, l ? why(l) : ""), h("em", {}, l ? `+${l.points}` : ""), h("b", {}, lampDigits(String(points))));
        }),
        d ? h("div", { class: "h2h" }, `The two of you over ${stageInfo(of).name.toLowerCase()}, all time: ${d.p1} – ${d.p2}`) : null
    );
}

/** The table on the hub and on the last board: who is where, out of the most anybody has. */
function nightTable(game: Game, honours?: Map<Seat, string>): HTMLElement {
    const table = game.tonight.table();
    const most = Math.max(1, table[0].points);
    return h(
        "div",
        { class: `night-table${honours ? " final" : ""}` },
        ...table.map(({ seat, points, place }) =>
            h(
                "div",
                { class: `nt-row seat${seat}${place === 1 && points ? " first" : ""}` },
                h("span", { class: "place" }, points || honours ? String(place) : "–"),
                seatMark(seat),
                h("div", { class: "who" }, h("b", {}, called(game, seat)), honours ? h("small", {}, honours.get(seat) ?? "") : null, h("i", { class: "track" }, h("i", { style: { width: `${(100 * points) / most}%` } }))),
                h("span", { class: "pts" }, lampDigits(String(points)))
            )
        )
    );
}

// ======================================================================================
// The Half-time Show: its ticket in Quick play, and its results
// ======================================================================================

export async function playShow(game: Game): Promise<void> {
    const out = await game.runShow({ again: () => void playShow(game), onQuit: () => eventSelect(game) });
    if (!out) return;
    showResults(game, out, {
        onContinue: async () => {
            game.endEvent();
            await game.ui.fadeOut();
            game.enterMenus();
            eventSelect(game);
            game.ui.fadeIn();
        },
        onRetry: () => {
            game.endEvent();
            void playShow(game);
        },
    });
}

/** Three rounds down the side, everyone across the top. */
export function showResults(game: Game, out: ShowOutcome, actions: { onContinue: () => void; onRetry?: () => void }): void {
    game.hud.clear();
    game.audio.playMusic("results");
    let used = false;
    const once = (fn: () => void) => () => {
        if (used) return;
        used = true;
        fn();
    };
    const won = (s: Seat) => out.rounds.reduce((n, r) => n + (r.lines.find((l) => l.seat === s)?.points ?? 0), 0);
    const all = seats(game).map((s) => ({ s, n: won(s) }));
    const best = Math.max(...all.map((a) => a.n));
    const stars = all.filter((a) => a.n === best).map((a) => called(game, a.s));
    const cont = bar("Continue", once(actions.onContinue), { icon: ICONS.next, primary: true });
    const grid = h(
        "div",
        { class: `show-grid of${all.length}`, role: "table", "aria-label": "The Half-time Show" },
        h("div", { class: "sg-row names", role: "row" }, h("span", {}), ...all.map(({ s }) => h("span", { class: `seat${s}`, role: "columnheader" }, seatMark(s), called(game, s)))),
        ...out.rounds.map((r) =>
            h("div", { class: "sg-row", role: "row" }, h("b", { role: "rowheader" }, r.name), ...all.map(({ s }) => {
                const l = r.lines.find((x) => x.seat === s)!;
                return h("span", { class: `seat${s}${l.points ? " won" : ""}`, role: "cell" }, h("i", {}, l.said), h("em", {}, `+${l.points}`));
            }))
        ),
        h("div", { class: "sg-row total", role: "row" }, h("b", { role: "rowheader" }, "The show"), ...all.map(({ s, n }) => h("span", { class: `seat${s}${n === best ? " won" : ""}`, role: "cell" }, h("em", {}, lampDigits(String(n))))))
    );
    const el = h(
        "div",
        { class: "score-screen", "data-light": game.hud.el.dataset.light },
        h(
            "div",
            { class: "board results show-results" },
            h(
                "div",
                { class: "head" },
                h("div", { class: "badge halfTime", style: { background: HALF_TIME.color } }, poster("halfTime")),
                h("div", { class: "titles" }, h("div", { class: "ev" }, HALF_TIME.name), h("h1", { class: "headline", style: { color: "var(--paper)" } }, stars.length === all.length ? "Honours even" : `${together(stars)} ${stars.length > 1 ? "steal" : "steals"} the show`))
            ),
            grid,
            h("div", { class: "res-extra" }, eveningStrip(game, "halfTime")),
            h("div", { class: "foot" }, filmReplay(game, "halfTime", () => (game.audio.playMusic("results"), game.ui.show(el, { focus: cont }))), actions.onRetry ? bar("Once more", once(actions.onRetry), { icon: ICONS.retry, slim: true }) : null, cont)
        )
    );
    game.ui.show(el, { focus: cont });
}

// ======================================================================================
// Party night
// ======================================================================================

/** Who is on the sofa first, then what is on. */
export function partyStart(game: Game): void {
    const ask = () => joinScreen(game, { done: (players) => ((game.players = players), propose(game)), cancel: () => mainMenu(game) });
    if (game.party && game.input.joined === game.players) propose(game);
    else ask();
}

/** The running order, on approval: draw another until somebody stops complaining. */
function propose(game: Game, night = new PartyNight(game, game.lastNight ?? undefined)): void {
    game.setAttractMode("events");
    const begin = () => {
        game.partyNight = game.lastNight = night;
        game.freshEvening();
        game.reel.clear();
        partyHub(game);
    };
    const go = bar("Start the evening", begin, { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme schedule party-night doors" },
        pageTitle("Party night", `${capital(number(night.events))} events and a show, about ${night.minutes(game.players)} minutes`),
        h(
            "div",
            { class: "hub" },
            h("div", { class: "tickets" }, ...night.stages.map((id, i) => stageTicket(game, night, i, id)), wildTicket("ceremony", "The ceremony", "One rostrum, one wooden spoon")),
            h(
                "div",
                { class: "panel" },
                h("h3", {}, "On the sofa"),
                h("div", { class: "sofa-list" }, ...seats(game).map((s) => h("div", { class: `sl-row seat${s}` }, seatMark(s), h("img", { class: "flag", src: flagDataUrl(game.seatProfile(s).nation), alt: game.seatProfile(s).nation.name }), h("b", {}, called(game, s)), caps(["left", "right", "action"], s)))),
                bar("Change who is playing", () => joinScreen(game, { done: (players) => ((game.players = players), propose(game)), cancel: () => propose(game, night) }), { icon: ICONS.players, slim: true }),
                h("ul", { class: "how-scored" }, h("li", {}, h("b", {}, "3"), "for every friend you beat"), h("li", {}, h("b", {}, "3 2 1"), "for a medal, rivals and all"), h("li", {}, h("b", {}, "2"), "for the best calls from the sofa"), h("li", {}, h("b", {}, "×2"), "on the last event"))
            )
        ),
        h("div", { class: "options-bar" }, difficultyGroup(game)),
        h("div", { class: "row actions" }, backBar(() => mainMenu(game)), bar("Draw again", () => propose(game, new PartyNight(game, night)), { icon: ICONS.retry, slim: true }), go)
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: go });
}

function stageTicket(game: Game, night: PartyNight, i: number, id: StageId): HTMLElement {
    const wet = night.shower === id;
    const time = night.timeOf(i);
    const hour = { day: "Afternoon", dusk: "Sunset", night: "Floodlit" }[time];
    const last = i === night.stages.length - 1;
    const sky = h("div", { class: `sky${wet ? " wet" : ""}${last ? " double" : ""}` }, icon(last ? ICONS.star : wet ? ICONS.rain : ICONS[time]), last ? "Counts double" : wet ? `${hour}, rain` : hour);
    const started = night === game.partyNight;
    const line = started && i < night.index ? game.tonight.events[i] : undefined;
    const meta = line ? h("span", { class: "party-line" }, ...line.lines.slice().sort((a, b) => b.points - a.points).map((l) => h("span", {}, seatMark(l.seat), ` +${l.points}`))) : started && i === night.index ? "Up next" : id === "halfTime" ? "For laughs, and points" : `Number ${i + 1}`;
    const card = ticket(game, id, () => (started && i === night.index ? void playNext(game) : game.audio.bad()), { done: !!line, meta, no: i + 1, sky: line ? null : sky });
    if (started && i === night.index) card.classList.add("current");
    return card;
}

/** The booth on the state of the evening. */
function word(game: Game, night: PartyNight): string {
    const [a, b] = game.tonight.table();
    const lead = a.points - b.points;
    const name = called(game, a.seat);
    if (!night.index) return "Nobody has any points yet, so nobody has lost any friends.";
    if (night.finale) return lead > 0 ? `${name} leads by ${number(lead)}, and this last one counts double. Nobody is safe.` : "All square at the top, and the last one counts double. Imagine.";
    if (lead === 0) return "Level at the top. Pass the biscuits and say nothing.";
    if (lead >= 12) return `${name} leads by ${number(lead)}. The rest of you might like to try.`;
    return night.next === "halfTime" ? `${name} leads by ${number(lead)}. Now, something with foam heads in it.` : `${name} leads by ${number(lead)}, and knows it.`;
}

/** Between events: the running order with what everybody made of it, and the score. */
export function partyHub(game: Game): void {
    const night = game.partyNight;
    if (!night) return mainMenu(game);
    const next = night.next;
    if (!next) return partyFinal(game);
    game.setAttractMode("events");
    const play = bar(`${night.finale ? "Last one" : "Next"}: ${stageInfo(next).name}`, () => void playNext(game), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme schedule party-night" },
        pageTitle("Party night", next === "halfTime" ? "Half-time" : `Event ${night.stages.slice(0, night.index + 1).filter((id) => id !== "halfTime").length} of ${night.events}`),
        h("div", { class: "hub" }, h("div", { class: "tickets" }, ...night.stages.map((id, i) => stageTicket(game, night, i, id)), wildTicket("ceremony", "The ceremony", "One rostrum, one wooden spoon")), h("div", { class: "panel" }, h("h3", {}, "Tonight"), nightTable(game))),
        h("div", { class: "note forecast" }, icon(ICONS.players), h("b", {}, "Babs"), h("span", {}, word(game, night))),
        h("div", { class: "row actions" }, bar("Call it a night", () => goodNight(game), { slim: true }), play)
    );
    game.ui.show(el, { onBack: () => goodNight(game), focus: play });
}

function goodNight(game: Game): void {
    const close = () => game.ui.overlay(null);
    const leave = () => {
        close();
        game.partyNight = null;
        game.reel.clear();
        mainMenu(game);
    };
    const early = game.tonight.events.length > 0;
    dialog(
        game,
        "Call it a night?",
        ["A party night is not saved. Its score stays up in Quick play for as long as you are all still here."],
        [bar("Stay", close, { primary: true, slim: true }), ...(early ? [bar("Straight to the ceremony", () => (close(), void ceremony(game)), { icon: ICONS.podium, slim: true })] : []), bar("Leave", leave, { slim: true })],
        close
    );
}

async function playNext(game: Game): Promise<void> {
    const night = game.partyNight;
    const id = night?.next;
    if (!night || !id) return;
    for (const s of seats(game)) night.field[s - 1] = game.human(s);
    const again = () => void playNext(game);
    const onward = async () => {
        game.endEvent();
        await game.ui.fadeOut();
        if (!night.next) return void ceremony(game);
        game.enterMenus();
        partyHub(game);
        game.ui.fadeIn();
    };
    if (id === "halfTime") {
        const out = await game.runShow({ again });
        if (!out) return;
        night.index++;
        return showResults(game, out, { onContinue: () => void onward() });
    }
    const out = await game.runEvent(id, night.field, { again });
    if (!out) return;
    night.index++;
    tallyMedals(game, out);
    results(game, out, { onContinue: () => void onward() });
}

/** The rostrum, the highlights, and the last board of the night. */
async function ceremony(game: Game): Promise<void> {
    await game.runPartyCeremony();
    if (game.reel.size > 0 && game.save.data.settings.replays) await game.reel.run(game, 6).catch((e) => game.log.report("The highlight reel", e));
    else await game.ui.fadeOut();
    game.enterMenus();
    partyFinal(game);
    game.ui.fadeIn();
}

function partyFinal(game: Game): void {
    // (a night that was cut short is still a night, if it had got going)
    if (game.tonight.events.length >= 3) game.save.data.career.parties++;
    const fresh = game.save.claim(2);
    game.save.write();
    const table = game.tonight.table();
    const winners = table.filter((r) => r.place === 1).map((r) => called(game, r.seat));
    game.audio.playMusic("finale");
    game.mood.set("night", 0.6);
    game.audio.cheer(1, 4);
    game.stadium.crowd.cheer(1.2, 0.6);
    game.stadium.crowd.waving = true;
    game.fx.confettiRain(game.cam.target.add(new Vector3(0, 6, 0)), 12, 8);
    game.fx.fireworks(new Vector3(0, 50, 0), 12, 90);
    const over = () => {
        game.reel.clear();
        game.stadium.crowd.waving = false;
        game.partyNight = null;
        game.audio.playMusic("menu");
    };
    const finish = bar("Finish", () => (over(), curtain(game)), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme final party-night" },
        pageTitle(winners.length === table.length ? "Everybody wins the night" : `${together(winners)} ${winners.length > 1 ? "share" : "wins"} the night`, `After ${number(game.tonight.events.length)} rounds`),
        h("div", { class: "panel" }, nightTable(game, game.tonight.honours()), ...fresh.map(unlockRow), h("div", { class: "row", style: { marginTop: "18px", justifyContent: "flex-end" } }, filmReel(game, () => game.ui.show(el, { focus: finish })), bar("Another night", () => (over(), propose(game)), { icon: ICONS.retry, slim: true }), finish))
    );
    game.ui.show(el, { focus: finish });
}
