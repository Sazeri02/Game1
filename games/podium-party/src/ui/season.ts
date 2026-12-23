import { Vector3 } from "../engine/babylon";
import { Championship } from "../game/championship";
import type { Game } from "../game/game";
import { flagDataUrl, nationByCode } from "../game/nations";
import { NOTES } from "../game/notes";
import { rivalById, rivalCompetitor } from "../game/rivals";
import type { GamesCheckpoint } from "../game/save";
import { ARCS, regardName } from "../game/season/arcs";
import { million, whisker, type Seen } from "../game/season/audience";
import type { House } from "../game/season/house";
import { SPONSORS, sponsor } from "../game/season/sponsors";
import * as S from "../game/season/season";
import { ELSEWHERE, ENDINGS, FOOTERS, HEADLINES, INVITED, MEETINGS, OPENINGS, POST, QUESTIONS, REPLIES, SLOTS, type Exchange, type Tone } from "../game/season/story";
import { twist } from "../game/season/twists";
import { EVENT_INFOS, EVENT_ORDER, isBetter, type Competitor, type EventId, type EventOutcome } from "../game/types";
import { keepsake } from "../game/unlocks";
import { t, tn, tr, shown } from "../text/t";
import { filmReel } from "./film";
import { ICONS, icon } from "./icons";
import { number, backBar, bar, dialog, ordinal, pageTitle } from "./parts";
import { snap } from "./photo";
import { portrait } from "./portrait";
import { poster } from "./posters";
import { championshipHub, curtain, mainMenu, medalTableEl, results, tallyMedals, ticket } from "./screens";
import { h, lampDigits } from "./ui";
import { unlockRow } from "./unlocks";
import "./season.css";

// The Season on screen. What happens in it is in game/season/season.ts; every screen here draws where
// the season has got to, and saves it before moving on, so that a closed window loses nothing.

const on = (game: Game): S.SeasonSave => game.save.data.season!;
const who = (game: Game): S.Entrant => ({ nation: game.save.data.profile.nation });
const slotOf = (s: S.SeasonSave) => SLOTS[s.slot];
const crowd = (s: S.SeasonSave, interest: number): string => t("{n} million", { n: million(interest, slotOf(s).reach) });
/** What everybody calls them: the surname. */
const surname = (id: string): string => rivalById(id)!.name.split(" ").slice(1).join(" ") || rivalById(id)!.name;
const flagOf = (game: Game, id: string): HTMLElement => {
    const n = id === S.YOU ? game.save.nation : nationByCode(rivalById(id)!.nation);
    return h("img", { class: "flag", src: flagDataUrl(n), alt: n.name });
};
const meetingName = (m: { grade: S.Grade; name: number }): string => t(MEETINGS[m.grade][m.name]);
/** What the first one gets everybody called by. */
const twistLine = (m: S.Meeting): string => t(twist(m.twist).what, { rival: surname(m.field[0]) });

/** Goes to wherever the season has got to. */
export function seasonGo(game: Game): void {
    const s = game.save.data.season;
    if (!s) return seasonStart(game);
    game.players = 1;
    game.championship = null;
    if (s.step === "desk") seasonDesk(game);
    else if (s.step === "meeting") seasonMeeting(game);
    else if (s.step === "paper") seasonPaper(game);
    else if (s.step === "post") seasonPost(game);
    else if (s.step === "games") (s.games ? toTheGames(game) : seasonInvite(game));
    else seasonEnd(game);
}

/** Out to the menu. It is all in the save already. */
export function seasonLeave(game: Game): void {
    game.reel.clear();
    game.championship = null;
}
const leave = (game: Game) => () => {
    seasonLeave(game);
    mainMenu(game);
};
const wayOut = (game: Game): HTMLElement => bar(t("Save and leave"), leave(game), { slim: true });

/** Ray, and then Babs. */
function booth(lines: Exchange, vars: Record<string, string> = {}): HTMLElement {
    return h("div", { class: "note season-booth" }, h("p", {}, h("b", {}, t("Ray")), h("span", {}, t(lines[0], vars))), h("p", { class: "babs" }, h("b", {}, t("Babs")), h("span", {}, t(lines[1], vars))));
}

const page = (game: Game, title: string): HTMLElement => pageTitle(title, `${t("Week {n} of {of}", { n: on(game).week, of: S.WEEKS })} · ${t(slotOf(on(game)).name)}`);

// ------------------------------------------------------------------ choosing a slot

/** Prime time wants to see a season first, and the satellite wants a win. */
function closed(game: Game, slot: number): string {
    const { finished, won } = game.save.data.seasons;
    if (slot === 2 && !finished.some((n) => n > 0)) return t("Finish a Season to be offered this one");
    if (slot === 3 && !won[2] && !won[3]) return t("Win the Games in prime time to be offered this one");
    return "";
}

export function seasonStart(game: Game): void {
    game.setAttractMode("events");
    game.players = 1;
    const { finished, won } = game.save.data.seasons;
    const begin = (slot: number) => {
        game.save.data.season = S.newSeason(slot, Math.floor(Math.random() * 1e9), who(game));
        game.save.write();
        seasonDesk(game);
    };
    const cards = SLOTS.map((slot, i) => {
        const why = closed(game, i);
        const n = finished[i];
        return h(
            "button",
            { class: `slot s${i}${why ? " shut" : ""}`, "data-nav": true, "aria-label": t(slot.name), onclick: () => (why ? (game.audio.bad(), game.ui.toast(why)) : begin(i)) },
            h("span", { class: "time" }, ["17:05", "18:00", "20:00", "03:30"][i]),
            h("b", {}, t(slot.name)),
            h("span", { class: "what" }, t(slot.what)),
            h("small", {}, why || (n ? `${tn(n, "Finished once", "Finished {n} times")}${won[i] ? ` · ${tn(won[i], "won once", "won {n} times")}` : ""}` : t("Up to {n} million watching", { n: million(80, slot.reach) })))
        );
    });
    const el = h(
        "div",
        { class: "programme schedule season doors" },
        pageTitle(t("The Season"), t("Ten weeks on the air, and then the Games")),
        booth([OPENINGS[0].good[0], OPENINGS[0].good[1]]),
        h("div", { class: "slots", role: "group", "aria-label": t("When you go out") }, ...cards),
        h(
            "ul",
            { class: "panel season-how" },
            h("li", {}, h("b", {}, t("Every week")), t("Three meetings want you, and you can only be at one. Each has a twist in it.")),
            h("li", {}, h("b", {}, t("Two ways up")), t("Finish well and the table takes you to the Games. Be worth watching and the viewers will.")),
            h("li", {}, h("b", {}, t("Then the post")), t("The rivals write. What you say to them, and about them, is remembered."))
        ),
        h("div", { class: "row actions" }, backBar(() => mainMenu(game)))
    );
    const pick = cards[Math.max(0, SLOTS.findIndex((x) => x.level === game.save.data.settings.difficulty && !closed(game, SLOTS.indexOf(x))))];
    game.ui.show(el, { onBack: () => mainMenu(game), focus: pick });
}

// ------------------------------------------------------------------ the desk: a week, and what is on

/** Everybody in it, with the line the invitations stop at. */
function tableEl(game: Game): HTMLElement {
    const s = on(game);
    return h(
        "ol",
        { class: "season-table", "aria-label": t("The standings") },
        ...S.table(s).map((l, i) => h("li", { class: `${l.id === S.YOU ? "you" : ""}${i === S.INVITED - 1 ? " cut" : ""}` }, h("i", {}, String(i + 1)), flagOf(game, l.id), h("span", {}, l.id === S.YOU ? t("You") : surname(l.id)), h("b", {}, String(l.points))))
    );
}

/** A bar for every week there has been, and the line that keeps the canals away. */
function viewersEl(s: S.SeasonSave): HTMLElement {
    const top = 80;
    const bars = Array.from({ length: S.WEEKS - 1 }, (_, i) => s.weeks[i]);
    return h(
        "div",
        { class: "viewers" },
        h("div", { class: "chart", role: "img", "aria-label": s.weeks.length ? t("{n} on average", { n: crowd(s, S.averageOf(s)) }) : t("Nothing on the air yet") },
            ...bars.map((w) => h("i", { class: w ? (w.interest >= S.LOVED ? "up" : "down") : "", style: { height: `${w ? Math.min(100, (100 * w.interest) / top) : 0}%` } })),
            h("em", { style: { bottom: `${(100 * S.LOVED) / top}%` } })
        ),
        h("p", {}, s.weeks.length ? t("{n} on average. The Controller would like {want}.", { n: crowd(s, S.averageOf(s)), want: million(S.LOVED, slotOf(s).reach) }) : t("The Controller would like {want} on average.", { want: crowd(s, S.LOVED) }))
    );
}

/** The posters of a meeting's events, side by side. A sealed envelope keeps the last to itself. */
function line(m: S.Meeting, done = 0): HTMLElement {
    return h("div", { class: `bill of${m.events.length}` }, ...m.events.map((id, i) => (m.twist === "sealed" && i === m.events.length - 1 && done < i ? h("span", { class: "field lucky", title: t("Nobody is saying") }, poster("lucky")) : h("span", { class: `field ${id}`, style: { background: EVENT_INFOS[id].color }, title: EVENT_INFOS[id].name }, poster(id)))));
}

/** "Top 3" */
const aim = (m: S.Meeting): string => (m.twist === "pairs" ? t("Top {n} of the pairs", { n: Math.ceil(m.place / 2) }) : t("Top {n}", { n: m.place }));

const GRADE_NAMES: Record<S.Grade, string> = { small: tr("A small one"), proper: tr("A proper meeting"), big: tr("A big night") };

function meetingCard(game: Game, m: S.Meeting, i: number): HTMLElement {
    const s = on(game);
    const tw = twist(m.twist);
    return h(
        "button",
        { class: `meeting ${m.grade}`, "data-nav": true, "aria-label": `${meetingName(m)}. ${t(tw.name)}. ${twistLine(m)}`, onclick: () => (S.enter(s, i), game.save.write(), seasonMeeting(game)) },
        line(m),
        h("span", { class: "grade" }, t(GRADE_NAMES[m.grade]), " · ", tn(m.events.length, "{n} event", "{n} events")),
        h("b", { class: "name" }, meetingName(m)),
        h("span", { class: "twist" }, icon(ICONS[tw.icon]), h("span", {}, h("b", {}, t(tw.name)), " ", twistLine(m))),
        h("span", { class: "flags" }, ...m.field.map((id) => flagOf(game, id))),
        h("span", { class: "aims" }, h("span", {}, icon(ICONS.podium), aim(m)), h("span", {}, icon(ICONS.players), crowd(s, m.interest)))
    );
}

export function seasonDesk(game: Game): void {
    const s = on(game);
    game.setAttractMode("events");
    const last = s.weeks[s.weeks.length - 1];
    const cards = s.offers.map((m, i) => meetingCard(game, m, i));
    const b = s.sponsor;
    const el = h(
        "div",
        { class: "programme schedule season desk" },
        page(game, t("The Season")),
        booth(!last || last.interest >= S.LOVED ? OPENINGS[s.week - 1].good : OPENINGS[s.week - 1].bad),
        h("div", { class: "hub" }, h("div", { class: "meetings" }, ...cards), h("div", { class: "panel" }, h("h3", {}, t("The table")), tableEl(game), viewersEl(s))),
        h("div", { class: "row actions" }, wayOut(game), h("div", { class: `patch${b ? "" : " none"}` }, b ? [h("b", {}, t(SPONSORS[b.id].name)), h("span", {}, `${t(SPONSORS[b.id].gives)}. ${t(SPONSORS[b.id].takes)}. ${tn(b.weeks, "One more week.", "{n} more weeks.")}`)] : h("span", {}, t("Pick a meeting. Nobody is paying you to, yet."))))
    );
    game.ui.show(el, { onBack: leave(game), focus: cards[1] });
    if (s.offer) telephone(game);
}

/** Somebody would like their name on your vest. */
function telephone(game: Game): void {
    const s = on(game);
    const it = sponsor(s.offer!);
    const answer = (yes: boolean) => () => {
        S.answerSponsor(s, yes);
        game.save.write();
        game.ui.overlay(null);
        if (yes) game.audio.perfect();
        seasonDesk(game);
    };
    dialog(
        game,
        t("The telephone is ringing"),
        [
            h("div", { class: "offer" }, h("b", {}, t(it.name)), h("q", {}, t(it.slogan))),
            h("ul", { class: "deal" }, h("li", { class: "gives" }, icon(ICONS.check), t(it.gives)), h("li", { class: "takes" }, icon(ICONS.crossed), t(it.takes)), h("li", {}, icon(ICONS.stopwatch), tn(it.weeks, "For one week", "For {n} weeks"))),
        ],
        [bar(t("Put them on the vest"), answer(true), { primary: true, icon: ICONS.check }), bar(t("Hang up"), answer(false), { slim: true })],
        answer(false)
    );
}

// ------------------------------------------------------------------ the meeting

const REASONS = 4;
/** "6.2 million: a win, SHOWTIME, weather" */
function watchedEl(s: S.SeasonSave, leg: S.Leg): HTMLElement {
    const top = [...leg.reasons].sort((a, b) => Math.abs(b.n) - Math.abs(a.n)).slice(0, REASONS);
    return h("div", { class: "circuit-score watched" }, icon(ICONS.players), h("b", {}, t("{n} watching", { n: crowd(s, leg.interest) })), ...top.map((r) => h("span", { class: r.n < 0 ? "minus" : "" }, `${t(r.why)} ${r.n < 0 ? "−" : "+"}${shown(million(Math.abs(r.n), slotOf(s).reach))}`)));
}

function standingEl(game: Game): HTMLElement {
    const s = on(game);
    const inIt = S.stillIn(s);
    return h(
        "ol",
        { class: "season-table meet", "aria-label": t("The meeting so far") },
        ...S.standing(s).map((l, i) => {
            const out = l.id === S.YOU ? !inIt.you : !inIt.rivals.includes(l.id);
            return h("li", { class: `${l.id === S.YOU ? "you" : ""}${out ? " out" : ""}` }, h("i", {}, l.with ? (i % 2 ? "" : String(i / 2 + 1)) : String(i + 1)), flagOf(game, l.id), h("span", {}, l.id === S.YOU ? t("You") : surname(l.id)), h("b", {}, String(l.points)));
        })
    );
}

export function seasonMeeting(game: Game): void {
    const s = on(game);
    const m = s.meeting!;
    if (S.meetingOver(s)) return void closeUp(game);
    game.setAttractMode("events");
    const at = s.legs.length;
    const tw = twist(m.twist);
    const cards = m.events.map((id, i) => {
        const leg = s.legs[i];
        const { time, rain } = S.outlook(s, m, i);
        if (m.twist === "sealed" && i === m.events.length - 1 && at < i) return h("div", { class: "ticket wild still" }, h("div", { class: "field lucky" }, poster("lucky")), h("div", { class: "name" }, t("Sealed")), h("div", { class: "meta" }, t("Nobody is saying")));
        const hour = { day: t("Afternoon"), dusk: t("Sunset"), night: t("Floodlit") }[time];
        const sky = leg ? null : h("div", { class: `sky${rain ? " wet" : ""}${m.twist === "double" && i === m.events.length - 1 ? " double" : ""}` }, icon(rain ? ICONS.rain : ICONS[time]), m.twist === "double" && i === m.events.length - 1 ? t("Counts twice") : rain ? t("{hour}, rain", { hour }) : hour);
        const c = ticket(game, id, () => (i === at ? void playLeg(game) : game.audio.bad()), { done: !!leg, meta: leg ? h("span", {}, h("b", {}, ordinal(leg.order.indexOf(S.YOU) + 1)), ` · ${crowd(s, leg.interest)}`) : i === at ? t("Up next") : t("Event {n}", { n: i + 1 }), no: i + 1, sky });
        if (i === at) c.classList.add("current");
        return c;
    });
    const play = bar(m.twist === "sealed" && at === m.events.length - 1 ? t("Open the envelope") : t("Next: {event}", { event: EVENT_INFOS[m.events[at]].name }), () => void playLeg(game), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme schedule season meet" },
        page(game, meetingName(m)),
        h("div", { class: "note forecast twist" }, icon(ICONS[tw.icon]), h("b", {}, t(tw.name)), h("span", {}, twistLine(m))),
        h(
            "div",
            { class: "hub" },
            h("div", { class: `tickets of${m.events.length}` }, ...cards),
            h("div", { class: "panel" }, h("h3", {}, t("The meeting")), standingEl(game), h("div", { class: "aims" }, h("span", { class: S.placeIn(s) <= m.place && at ? "met" : "" }, icon(ICONS.podium), aim(m)), h("span", { class: S.interestOf(s) >= m.interest ? "met" : "" }, icon(ICONS.players), at ? t("{n}, for {want}", { n: crowd(s, S.interestOf(s)), want: million(m.interest, slotOf(s).reach) }) : crowd(s, m.interest))))
        ),
        h("div", { class: "row actions" }, wayOut(game), play)
    );
    game.ui.show(el, { onBack: leave(game), focus: play });
}

/** The field for an event of the season: you, and whichever rivals are in it. */
function cast(game: Game, ids: readonly string[], level: House["level"]): Competitor[] {
    const mine = game.save.data.profile.nation;
    const known = ids.map((id) => rivalCompetitor(rivalById(id)!, level!));
    // (somebody changed nations half-way through a season: two in the same colours is nobody's fault)
    return [game.human(1), ...known.filter((c) => c.nation.code !== mine || ids.length <= 7)];
}

/** What a viewer would have made of it. */
function seenIn(game: Game, o: EventOutcome, wet: boolean): Seen {
    const me = o.playerRow!;
    const others = o.rows.filter((r) => r !== me && isFinite(r.value) && (me.team === undefined || r.team !== me.team));
    const near = Math.min(Infinity, ...others.map((r) => Math.abs(r.value - me.value)));
    return {
        event: o.eventId, rank: me.rank, of: Math.max(...o.rows.map((r) => r.rank)), blank: !isFinite(me.value), close: isFinite(me.value) && near <= whisker(o.eventId), record: o.newRecord, best: o.personalBest && !!o.stats.better,
        showtimes: o.stats.showtimes ?? 0, peak: o.stats.peakHype ?? 0, showboat: (o.stats.showboat ?? 0) > 0.6, bloopers: o.stats.bloopers ?? 0, wet,
    };
}

/** Everybody by id, best first; on a team, you before your team-mate. */
function orderOf(o: EventOutcome): string[] {
    const ids = o.rows.map((r) => ({ id: r.competitor.isPlayer ? S.YOU : (r.competitor.rival?.id ?? ""), rank: isFinite(r.value) ? r.rank : 99 })).filter((x) => x.id);
    return ids.sort((a, b) => a.rank - b.rank || (a.id === S.YOU ? -1 : b.id === S.YOU ? 1 : 0)).map((x) => x.id);
}

/** The best picture of the meeting so far, for the front page. Not kept: a paper is for a day. */
let front: { of: string; worth: number; picture: HTMLCanvasElement } | null = null;
const issue = (s: S.SeasonSave) => `${s.seed}/${s.week}`;

async function playLeg(game: Game): Promise<void> {
    const s = on(game);
    const m = s.meeting!;
    const at = s.legs.length;
    const id = m.events[at];
    const house = S.houseOf(s);
    const { time, rain } = S.outlook(s, m, at);
    const field = cast(game, S.stillIn(s).rivals, house.level);
    game.players = 1;
    game.pruneAthletes(new Set(field.map((c) => c.id)));
    const out = await game.runEvent(id, field, { time, rain, house, running: true, again: () => void playLeg(game), onQuit: () => (game.enterMenus(), seasonMeeting(game)) });
    if (!out?.playerRow) return;
    const seen = seenIn(game, out, game.wet);
    const leg = S.bank(s, orderOf(out), seen);
    game.save.write();
    tallyMedals(game, out);
    const worth = (seen.bloopers ? 3 : 0) + (seen.rank === 1 ? 2 : 0) + (seen.record ? 4 : 0) + (seen.showtimes ? 1 : 0) + at * 0.1;
    if (!front || front.of !== issue(s) || front.worth <= worth) void snap(game).then((picture) => picture && (front = { of: issue(s), worth, picture }));
    results(game, out, {
        strip: watchedEl(s, leg),
        onContinue: async () => {
            game.endEvent();
            await game.ui.fadeOut();
            game.enterMenus();
            seasonMeeting(game);
            game.ui.fadeIn();
        },
    });
}

/** The last event is in: the rostrum if you are on it, and then the paper. */
async function closeUp(game: Game): Promise<void> {
    const s = on(game);
    const m = s.meeting!;
    const table = S.standing(s);
    S.closeMeeting(s);
    const book = game.save.data.seasons;
    book.weeks++;
    game.save.write();
    const place = s.weeks[s.weeks.length - 1].place;
    if (place <= 3) {
        const field = cast(game, m.field, slotOf(s).level);
        const person = (id: string) => field.find((c) => (id === S.YOU ? c.isPlayer : c.rival?.id === id));
        const steps = m.twist === "pairs" ? [0, 2, 4].map((i) => table.slice(i, i + 2)) : table.slice(0, 3).map((l) => [l]);
        const top = steps.map((x) => x.map((l) => person(l.id)).filter((c): c is Competitor => !!c));
        if (top.every((x) => x.length)) await game.runMeetingCeremony(top, meetingName(m));
        await game.ui.fadeOut();
        game.enterMenus();
        seasonPaper(game);
        game.ui.fadeIn();
    } else seasonPaper(game);
}

// ------------------------------------------------------------------ Sunday's paper, and the microphone

export function seasonPaper(game: Game): void {
    const s = on(game);
    const m = s.meeting!;
    const w = s.weeks[s.weeks.length - 1];
    game.setAttractMode("events");
    const me = game.save.data.profile.name;
    const about = s.question ? surname(s.question.rival) : surname(m.field[0]);
    const words = { name: me, event: EVENT_INFOS[(s.legs.find((l) => l.record) ?? s.legs[s.legs.length - 1]).event].name, rival: m.twist === "pairs" || m.twist === "grudge" ? surname(m.field[0]) : about };
    const photo = h("div", { class: "photo" }, front?.of === issue(s) ? front.picture : portrait(game.playerCompetitor().appearance));
    const tick = (ok: boolean) => icon(ok ? ICONS.check : ICONS.crossed, `ico ${ok ? "yes" : "no"}`);
    const onward = bar(t("Open the post"), () => (S.openPost(s, game.playerCompetitor().nation.code), game.save.write(), seasonPost(game)), { icon: ICONS.next, primary: true });
    const mic = h("div", { class: "panel microphone" });
    const ask = () => {
        const q = s.question && QUESTIONS[s.question.q];
        if (!q) return mic.replaceChildren(h("h3", {}, t("At the microphone")), h("p", {}, t("Nobody had any questions. One of them had gone to find the bus.")));
        const say = (tone: Tone) => () => {
            S.say(s, tone);
            game.save.write();
            game.audio.select();
            ask();
            game.ui.setFocus(onward, false);
        };
        const rival = s.question!.rival;
        const answers = (["kind", "cheeky", "plain"] as const).map((tone) => h("button", { class: `answer ${tone}${s.said === tone ? " said" : ""}`, "data-nav": !s.said, disabled: !!s.said, onclick: say(tone) }, h("q", {}, t(q[tone]))));
        mic.replaceChildren(
            h("h3", {}, t("At the microphone")),
            h("div", { class: "asks" }, portrait(rivalCompetitor(rivalById(rival)!, "normal").appearance), h("p", {}, t(q.asks, { rival: surname(rival) }))),
            ...answers,
            s.said
                ? h("p", { class: "after" }, h("b", {}, t("Babs")), " ", t(REPLIES[s.said][(s.seed + s.week) % 2]), h("small", {}, t("{name}: {what}", { name: surname(rival), what: regardName(s.regard[rival]) })))
                : h("p", { class: "hint" }, t("Kindness makes friends. Cheek makes viewers. Say what you like."))
        );
        onward.classList.toggle("off", !s.said);
    };
    ask();
    const el = h(
        "div",
        { class: "programme schedule season paper" },
        h(
            "div",
            { class: "spread" },
            h(
                "article",
                { class: "stripe-news", "aria-label": t("The Evening Stripe") },
                h("header", {}, h("span", {}, t("Week {n}", { n: s.week })), h("b", {}, t("The Evening Stripe")), h("span", {}, t("Late edition"))),
                h("h1", {}, t(HEADLINES[s.headline].head, words)),
                h("div", { class: "story" }, photo, h("div", { class: "column" }, h("p", { class: "sub" }, t(HEADLINES[s.headline].sub, words)),
                    h("p", { class: "aside" }, h("b", {}, t("Elsewhere")), " ", t(ELSEWHERE[(s.seed + s.week) % ELSEWHERE.length], { rival: surname(w.away.rival), meeting: t(MEETINGS[w.away.grade][w.away.name]) })), h("dl", {},
                    h("dt", {}, tick(w.result), meetingName(m)), h("dd", {}, t("{n} of {of}", { n: ordinal(w.place), of: m.twist === "pairs" ? 4 : 8 })),
                    h("dt", {}, tick(w.ratings), t("Watched by")), h("dd", {}, crowd(s, w.interest)),
                    h("dt", {}, icon(ICONS.star), t("To the table")), h("dd", {}, tn(w.points, "+{n} point", "+{n} points"))))),
                h("footer", {}, t(FOOTERS[(s.seed + s.week) % FOOTERS.length]))
            ),
            mic
        ),
        h("div", { class: "row actions" }, wayOut(game), onward)
    );
    const heard = mic.querySelector<HTMLElement>(".answer:not([disabled])");
    game.ui.show(el, { onBack: leave(game), focus: heard ?? onward });
}

// ------------------------------------------------------------------ the post

/** Something the coach would like to see done: a note not earned yet, in an event that has been about. */
function lesson(game: Game, s: S.SeasonSave): { event: EventId; text: string } {
    const wanting = EVENT_ORDER.flatMap((event) => game.save.goals(event).notes.filter((n) => !n.done).map((n) => ({ event, text: n.text })));
    const list = wanting.length ? wanting : EVENT_ORDER.map((event) => ({ event, text: NOTES[event][2].text }));
    return list[(s.seed + s.week * 5) % list.length];
}

/** Which letter is open, and what came of the ones that have been answered. */
let open: { week: string; at: string; done: Map<string, string> } | null = null;

/** What was in the parcel is yours, this season and every other. */
function keep(game: Game, rival: string): void {
    const { save } = game;
    if (!save.data.seasons.parcels.includes(rival)) save.data.seasons.parcels.push(rival);
    const { id } = keepsake(rival);
    if (!save.data.have.includes(id)) save.data.have.push(id);
    game.honours.award("PARCEL");
}

export function seasonPost(game: Game, at?: string): void {
    const s = on(game);
    game.setAttractMode("events");
    if (open?.week !== issue(s)) open = { week: issue(s), at: s.post[0], done: new Map() };
    const mat = open;
    const all = [...new Set([...mat.done.keys(), ...s.post])];
    mat.at = at ?? (all.includes(mat.at) ? mat.at : (s.post[0] ?? all[0]));
    const spent = s.time <= 0;
    const onward = bar(t("On to week {n}", { n: s.week + 1 }), () => {
        S.nextWeek(s, who(game));
        game.save.write();
        front = null;
        seasonGo(game);
    }, { icon: ICONS.next, primary: spent });
    const sender = (id: string) => (ARCS[id] ? rivalById(id)!.name : t(POST[id as keyof typeof POST].from));
    const settle = (id: string, how: S.Reply, said: string) => {
        S.reply(s, id, how);
        mat.done.set(id, said);
        game.save.write();
        seasonPost(game, id);
    };
    const kindOf = (id: string) => (ARCS[id] ? (S.chapter(s, id) === 3 ? t("A parcel") : S.chapter(s, id) === 2 ? t("A challenge") : regardName(s.regard[id])) : id === "rest" ? t("Both evenings") : t("One evening"));
    const envelopes = all.map((id) =>
        h("button", { class: `envelope${id === mat.at ? " selected" : ""}${mat.done.has(id) ? " done" : ""}${ARCS[id] && !mat.done.has(id) && S.chapter(s, id) === 3 ? " parcel" : ""}`, "data-nav": true, "data-id": id, onclick: () => seasonPost(game, id) },
            ARCS[id] ? portrait(rivalCompetitor(rivalById(id)!, "normal").appearance) : icon(ICONS[id === "coach" ? "stopwatch" : id === "fete" ? "cheer" : "night"]),
            h("span", {}, h("b", {}, sender(id)), h("small", {}, mat.done.has(id) ? t("Answered") : kindOf(id))))
    );
    const id = mat.at;
    const letter = h("article", { class: "letter" });
    const buttons: HTMLElement[] = [];
    const answered = mat.done.get(id);
    if (ARCS[id]) {
        const arc = ARCS[id];
        const ch = S.chapter(s, id);
        const warm = S.friendly(s, id);
        if (answered !== undefined) letter.append(h("p", { class: "text" }, t(answered)));
        else if (ch === 1) {
            letter.append(h("p", { class: "text" }, t(arc.asks)));
            buttons.push(bar(t("Say yes"), () => settle(id, "yes", arc.yes), { icon: ICONS.check, primary: true }), bar(t("Say no"), () => settle(id, "no", arc.no), { slim: true }));
        } else if (ch === 2) {
            letter.append(h("p", { class: "text" }, t(warm ? arc.warm : arc.cold)), h("p", { class: "stake" }, icon(ICONS.crossed), t("{event}. Finish ahead of {rival} for four points. Lose, and they get them.", { event: EVENT_INFOS[arc.event].name, rival: surname(id) })));
            buttons.push(bar(t("Accept"), () => void duel(game, id), { icon: ICONS.next, primary: true }));
        } else {
            letter.append(h("p", { class: "text" }, t(warm ? arc.friend : arc.foe)));
            buttons.push(bar(t("Open the parcel"), () => {
                keep(game, id);
                game.audio.fanfare("gold");
                settle(id, "open", warm ? arc.friend : arc.foe);
            }, { icon: ICONS.star, primary: true }));
        }
        letter.prepend(h("header", {}, portrait(rivalCompetitor(rivalById(id)!, "normal").appearance), h("div", {}, h("b", {}, rivalById(id)!.name), h("small", {}, `${t(rivalById(id)!.nickname)} · ${t(regardName(s.regard[id]))}`))));
        if (answered !== undefined && s.parcels.includes(id) && s.letters[id] >= 3) letter.append(unlockRow(keepsake(id)));
    } else {
        const p = POST[id as keyof typeof POST];
        const note = lesson(game, s);
        letter.append(h("header", {}, h("div", {}, h("b", {}, t(p.from)))), h("p", { class: "text" }, answered !== undefined ? t(answered) : id === "coach" ? t(p.text, { note: note.text, event: EVENT_INFOS[note.event].name }) : t(p.text)));
        if (answered === undefined) {
            letter.append(h("p", { class: "stake" }, icon(ICONS.star), id === "coach" ? t("Next week the crowd has heard about you before you start.") : id === "fete" ? t("More people will tune in next week.") : t("Next week the rivals will have relaxed a little.")));
            buttons.push(bar(t(p.go), () => (id === "coach" ? void train(game, note.event) : settle(id, "done", (p as { done: string }).done)), { icon: ICONS.check, primary: true }));
        }
    }
    const el = h(
        "div",
        { class: "programme schedule season post" },
        page(game, t("The post")),
        h("div", { class: "note forecast" }, icon(ICONS.night), h("b", {}, tn(s.time, "One evening left", "{n} evenings left")), h("span", {}, spent ? t("That is the week gone. The rest will keep.") : t("Each letter takes an evening. A parcel takes no time at all."))),
        h("div", { class: "mat" }, h("div", { class: "envelopes" }, ...envelopes), h("div", { class: "opened" }, letter, h("div", { class: "row replies" }, ...(spent && S.chapter(s, id) !== 3 ? [] : buttons)))),
        h("div", { class: "row actions" }, wayOut(game), onward)
    );
    const next = !spent || (ARCS[id] && S.chapter(s, id) === 3) ? (buttons[0] ?? envelopes[all.findIndex((x) => s.post.includes(x))]) : null;
    game.ui.show(el, { onBack: leave(game), focus: next ?? onward });
}

/** An evening's event that is nobody's meeting: with the coach, or against one of them. */
async function evening(game: Game, event: EventId, ids: string[], house: House, again: () => void): Promise<EventOutcome | null> {
    const field = cast(game, ids, house.level);
    game.pruneAthletes(new Set(field.map((c) => c.id)));
    const out = await game.runEvent(event, field, { time: "dusk", rain: false, house, again, onQuit: () => (game.enterMenus(), seasonPost(game)) });
    if (out) tallyMedals(game, out);
    return out;
}
const back = (game: Game, then: () => void) => async () => {
    game.endEvent();
    await game.ui.fadeOut();
    game.enterMenus();
    then();
    game.ui.fadeIn();
};

/** Seven of them, this one first. */
const company = (game: Game, s: S.SeasonSave, first?: string): string[] => {
    const rest = S.table(s).map((l) => l.id).filter((id) => id !== S.YOU && id !== first && rivalById(id)!.nation !== game.save.data.profile.nation);
    return [...(first ? [first] : []), ...rest].slice(0, 7);
};

async function duel(game: Game, id: string): Promise<void> {
    const s = on(game);
    const arc = ARCS[id];
    const out = await evening(game, arc.event, company(game, s, id), { level: slotOf(s).level }, () => void duel(game, id));
    if (!out) return;
    const them = out.rows.find((r) => r.competitor.rival?.id === id);
    const me = out.playerRow!;
    const won = isFinite(me.value) && (!them || !isFinite(them.value) || isBetter(EVENT_INFOS[out.eventId], me.value, them.value) || me.value === them.value);
    const line = won ? t("You had the better of {rival}. Four points, and the last biscuit.", { rival: surname(id) }) : t("{rival} had the better of you. They were quite nice about it, which was worse.", { rival: surname(id) });
    results(game, out, { strip: h("div", { class: "circuit-score" }, icon(ICONS.crossed), line), onContinue: back(game, () => ((mat) => (S.reply(s, id, won ? "won" : "lost"), mat.done.set(id, line), game.save.write(), seasonPost(game, id)))(open ?? (open = { week: issue(s), at: id, done: new Map() }))) });
}

async function train(game: Game, event: EventId): Promise<void> {
    const s = on(game);
    const before = game.save.stars;
    const out = await evening(game, event, company(game, s), { level: slotOf(s).level, form: { "*": -0.06 } }, () => void train(game, event));
    if (!out) return;
    results(game, out, { onContinue: back(game, () => {
        S.reply(s, "coach", "done");
        (open ??= { week: issue(s), at: "coach", done: new Map() }).done.set("coach", game.save.stars > before ? POST.coach.done : POST.coach.missed);
        game.save.write();
        seasonPost(game, "coach");
    }) });
}

// ------------------------------------------------------------------ week ten

function seasonInvite(game: Game): void {
    const s = on(game);
    game.setAttractMode("events");
    const how = S.invitation(s);
    const parcels = S.parcelsDue(s);
    const go = bar(t("To the Summer Games"), () => toTheGames(game), { icon: ICONS.podium, primary: true });
    const last = s.weeks[s.weeks.length - 1];
    const el = h(
        "div",
        { class: "programme schedule season desk invite" },
        page(game, t("The Summer Games")),
        booth(last.interest >= S.LOVED ? OPENINGS[S.WEEKS - 1].good : OPENINGS[S.WEEKS - 1].bad),
        h(
            "div",
            { class: "hub" },
            h(
                "div",
                { class: "panel invitation" },
                h("h2", {}, t("You are invited")),
                h("p", { class: "line" }, t(INVITED[how][0])),
                h("p", { class: "line babs" }, h("b", {}, t("Babs")), " ", t(INVITED[how][1])),
                h("p", {}, t("Events: {n}. Rivals: seven. Medal tables: one. It saves after every event.", { n: number(EVENT_ORDER.length) })),
                h("div", { class: "flags" }, ...S.gamesField(s, who(game).nation).map((id) => flagOf(game, id))),
                parcels.length ? bar(tn(parcels.length, "There is a parcel first", "There are {n} parcels first"), () => (S.openPost(s), (s.post = parcels), (s.time = 0), (s.step = "games"), lastParcels(game, parcels)), { icon: ICONS.star, slim: true }) : null
            ),
            h("div", { class: "panel" }, h("h3", {}, t("The table")), tableEl(game), viewersEl(s))
        ),
        h("div", { class: "row actions" }, wayOut(game), go)
    );
    game.ui.show(el, { onBack: leave(game), focus: go });
}

/** Whatever was still in the post when the season ended. */
function lastParcels(game: Game, ids: string[]): void {
    const s = on(game);
    const id = ids[0];
    if (!id) return seasonInvite(game);
    const warm = S.friendly(s, id);
    dialog(game, t("From {rival}", { rival: rivalById(id)!.name }), [t(warm ? ARCS[id].friend : ARCS[id].foe), unlockRow(keepsake(id))], [bar(t("Thank you"), () => {
        S.reply(s, id, "open");
        keep(game, id);
        game.save.write();
        game.ui.overlay(null);
        lastParcels(game, ids.slice(1));
    }, { primary: true })]);
}

function toTheGames(game: Game): void {
    const s = on(game);
    const level = slotOf(s).level;
    game.players = 1;
    const field = s.games ? [] : cast(game, S.gamesField(s, who(game).nation), level);
    const ch = new Championship(game, s.games, { field, level });
    game.championship = ch;
    game.reel.clear();
    if (s.games) game.hype.restore(s.games.hype);
    else {
        s.games = ch.checkpoint(game);
        game.save.write();
    }
    championshipHub(game);
}

/** One more event of the Games is in the book. */
export function seasonGamesSoFar(game: Game, cp: GamesCheckpoint): void {
    on(game).games = cp;
    game.save.write();
}

/** The last medal has gone: the season's own ending. */
export function seasonFinale(game: Game, place: number): void {
    const s = on(game);
    const book = game.save.data.seasons;
    S.finish(s, place);
    book.finished[s.slot]++;
    if (place === 1) book.won[s.slot]++;
    book.best = Math.max(book.best, S.averageOf(s));
    book.weeks++;
    game.honours.season(place === 1);
    game.save.write();
    seasonEnd(game);
}

function seasonEnd(game: Game): void {
    const s = on(game);
    const ch = game.championship;
    const end = ENDINGS[s.ending ?? "neither"];
    const grand = s.final === 1;
    game.audio.playMusic("finale");
    game.mood.set("night", 0.6);
    game.audio.cheer(grand ? 1 : 0.6, 4);
    game.stadium.crowd.waving = true;
    game.fx.confettiRain(game.cam.target.add(new Vector3(0, 6, 0)), 12, 8);
    if (grand) game.fx.fireworks(new Vector3(0, 50, 0), 12, 90);
    const done = (then: () => void) => () => {
        game.stadium.crowd.waving = false;
        game.save.data.season = null;
        game.save.write();
        seasonLeave(game);
        game.audio.playMusic("menu");
        then();
    };
    const fresh = game.save.claim(3);
    const finish = bar(t("Good night"), done(() => curtain(game)), { icon: ICONS.next, primary: true });
    const better = s.slot < 3 && !closed(game, s.slot + 1) ? SLOTS[s.slot + 1] : null;
    const el = h(
        "div",
        { class: "programme schedule season desk ending" },
        pageTitle(t(end.title), t(slotOf(s).name)),
        booth([end.ray, end.babs]),
        h(
            "div",
            { class: "hub" },
            h(
                "div",
                { class: "panel tally" },
                h("div", { class: "facts" },
                    h("div", {}, h("b", {}, lampDigits(ordinal(s.final))), h("span", {}, t("at the Games"))),
                    h("div", {}, h("b", {}, lampDigits(ordinal(S.rankOf(s)))), h("span", {}, t("in the table"))),
                    h("div", {}, h("b", {}, lampDigits(million(S.averageOf(s), slotOf(s).reach))), h("span", {}, t("million watching"))),
                    h("div", {}, h("b", {}, lampDigits(String(s.parcels.length))), h("span", {}, tn(s.parcels.length, "parcel", "parcels")))),
                viewersEl(s),
                h("div", { class: "friends" }, ...Object.entries(s.regard).sort((a, b) => b[1] - a[1]).filter(([, n], i, l) => Math.abs(n) >= 1 && (i < 3 || i >= l.length - 2)).map(([id, n]) => h("span", {}, flagOf(game, id), t("{name}: {what}", { name: surname(id), what: regardName(n) })))),
                ...fresh.map(unlockRow),
                better ? h("p", { class: "line" }, t("There is an offer on the desk: {slot}.", { slot: t(better.name) })) : null
            ),
            h("div", { class: "panel" }, ch ? [h("h3", {}, t("Medal table")), medalTableEl(ch)] : [h("h3", {}, t("The table")), tableEl(game)])
        ),
        h("div", { class: "row actions" }, bar(t("Another season"), done(() => seasonStart(game)), { slim: true, icon: ICONS.retry }), h("div", { class: "row" }, ch ? filmReel(game, () => game.ui.show(el, { focus: finish })) : null, finish))
    );
    game.ui.show(el, { focus: finish });
}
