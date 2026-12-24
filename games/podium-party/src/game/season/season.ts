import { rng } from "../../characters/appearance";
import type { MoodName } from "../../world/mood";
import { RIVALS } from "../rivals";
import { EVENT_INFOS, EVENT_ORDER, type EventId } from "../types";
import type { GamesCheckpoint } from "../save";
import { ARCS, MOST_REGARD } from "./arcs";
import { watched, type Reason, type Seen } from "./audience";
import { together, type House } from "./house";
import { SPONSOR_IDS, sponsor, type SponsorId } from "./sponsors";
import { HEADLINES, MEETINGS, QUESTIONS, SLOTS, type Ending, type Tone } from "./story";
import { TWIST_IDS, twist, type TwistId } from "./twists";

// The Season: ten weeks on the air, ending at the Summer Games. This is the whole of it as rules and
// numbers, with nothing on screen and no events in it: the screens (ui/season.ts) draw what is here
// and tell it what happened. Everything drawn by lot comes from the season's own seed.

export const WEEKS = 10;
export const YOU = "you";
/** Evenings in a week for answering the post. */
export const EVENINGS = 2;
export type Grade = keyof typeof MEETINGS;
export const GRADES: readonly Grade[] = ["small", "proper", "big"];

export interface Meeting {
    /** which of the meetings of its size (their names are in story.ts) */
    name: number;
    grade: Grade;
    events: EventId[];
    twist: TwistId;
    hours: MoodName[];
    wet: EventId[];
    /** the seven rivals who have entered, by id; the first one is the point of a grudge or a pair */
    field: string[];
    /** the place in the meeting to finish in, or better, and the interest to reach */
    place: number;
    interest: number;
}

/** One event of a meeting, as it went. */
export interface Leg {
    event: EventId;
    /** who finished where, best first: rival ids and YOU */
    order: string[];
    interest: number;
    reasons: Reason[];
    bloopers: number;
    showtimes: number;
    record: boolean;
}

/** A week, once it is in the paper. */
export interface Week {
    grade: Grade;
    name: number;
    place: number;
    points: number;
    interest: number;
    result: boolean;
    ratings: boolean;
    twist: TwistId;
    /** who won the best of the meetings you were not at, and which that was */
    away: { rival: string; grade: Grade; name: number };
}

export type Step = "desk" | "meeting" | "paper" | "post" | "games" | "over";

export interface SeasonSave {
    seed: number;
    slot: number;
    week: number;
    step: Step;
    offers: Meeting[];
    /** the one that was chosen, and what has happened in it */
    meeting: Meeting | null;
    legs: Leg[];
    weeks: Week[];
    /** season points, by rival id and YOU */
    table: Record<string, number>;
    regard: Record<string, number>;
    /** how many of their three letters each rival has written */
    letters: Record<string, number>;
    sponsor: { id: SponsorId; weeks: number } | null;
    /** who is on the telephone, if anybody, and who has been */
    offer: SponsorId | null;
    called: SponsorId[];
    /** how often each event has been run, and what was on last week */
    run: Partial<Record<EventId, number>>;
    last: EventId[];
    /** interest that carries into next week: a row, or good manners */
    buzz: number;
    /** the question at the microphone, and who it is about */
    question: { q: number; rival: string } | null;
    said: Tone | null;
    headline: number;
    /** headlines printed and questions asked so far this season: nobody hears one twice */
    told: number[];
    asked: number[];
    /** letters on the mat: rival ids, "coach", "fete", "rest"; and evenings left to answer them in */
    post: string[];
    time: number;
    /** what last week's evenings were spent on, if it shows */
    prep: "coach" | "rest" | null;
    /** parcels opened this season, by rival id */
    parcels: string[];
    games: GamesCheckpoint | null;
    ending: Ending | null;
    /** where the Games finished for you */
    final: number;
}

const POINTS: Record<Grade, readonly number[]> = { small: [8, 6, 5, 4, 3, 2, 1, 0], proper: [12, 9, 7, 6, 5, 3, 2, 1], big: [16, 12, 10, 8, 6, 4, 3, 2] };
/** What the rivals who are somewhere else this week bring home. */
const ELSEWHERE = [10, 8, 6, 4, 3];
/** How many events there are to a meeting. */
export const SIZE: Record<Grade, number> = { small: 3, proper: 4, big: 5 };
const PLACE: Record<Grade, number> = { small: 2, proper: 3, big: 4 };
const INTEREST: Record<Grade, number> = { small: 38, proper: 46, big: 54 };
const STRENGTH: Record<Grade, number> = { small: -0.1, proper: 0, big: 0.07 };
/** The places that go to the Games by right. */
export const INVITED = 8;
/** What a season has to average for the Controller to want another one. */
export const LOVED = 44;

/** The luck of one part of one week. */
const luck = (s: Pick<SeasonSave, "seed" | "week">, what: number) => {
    const r = rng((s.seed * 31 + s.week * 7919 + what * 104729) >>> 0);
    for (let i = 0; i < 4; i++) r();
    return r;
};
const shuffle = <T>(r: () => number, list: readonly T[]): T[] => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
};

/** Everything a season needs to know about whoever is playing it. */
export interface Entrant {
    nation: string;
    /** events to draw from (default: all of them) */
    events?: readonly EventId[];
}

export function newSeason(slot: number, seed: number, who: Entrant): SeasonSave {
    const s: SeasonSave = {
        seed, slot, week: 1, step: "desk", offers: [], meeting: null, legs: [], weeks: [], table: { [YOU]: 0 }, regard: {}, letters: {}, sponsor: null, offer: null, called: [],
        run: {}, last: [], buzz: 0, question: null, said: null, headline: 0, told: [], asked: [], post: [], time: 0, prep: null, parcels: [], games: null, ending: null, final: 0,
    };
    for (const r of RIVALS) (s.table[r.id] = 0), (s.regard[r.id] = 0), (s.letters[r.id] = 0);
    openWeek(s, who);
    return s;
}

/** Monday: three meetings to choose from, and perhaps somebody on the telephone. */
export function openWeek(s: SeasonSave, who: Entrant): void {
    s.step = s.week >= WEEKS ? "games" : "desk";
    s.meeting = null;
    s.legs = [];
    s.question = s.said = null;
    s.post = [];
    s.offers = s.step === "games" ? [] : draw(s, who);
    // a sponsor rings in the even weeks, unless there is one already
    const free = SPONSOR_IDS.filter((id) => !s.called.includes(id));
    s.offer = s.step === "desk" && s.week % 2 === 0 && !s.sponsor && free.length ? free[Math.floor(luck(s, 5)() * free.length)] : null;
}

function draw(s: SeasonSave, who: Entrant): Meeting[] {
    const r = luck(s, 1);
    const all = who.events ?? EVENT_ORDER;
    // what has been run least comes up first, and never the same event at two meetings if it can be helped
    const queue = shuffle(r, all).sort((a, b) => (s.run[a] ?? 0) - (s.run[b] ?? 0) + (s.last.includes(a) ? 0.5 : 0) - (s.last.includes(b) ? 0.5 : 0));
    const pool = RIVALS.filter((x) => x.nation !== who.nation).map((x) => x.id);
    // nor the same twist as last week or the week before, whichever meeting it was at
    const recent = s.weeks.slice(-2).map((w) => w.twist);
    const twists = shuffle(r, TWIST_IDS).sort((a, b) => recent.lastIndexOf(a) - recent.lastIndexOf(b));
    // (the first week is the first week: nothing in it that would put a newcomer out on their ear)
    const gentle: TwistId[] = ["fullHouse", "late", "foam", "double"];
    // dealt round the table, so that all three meetings have something new in them
    const hands: EventId[][] = GRADES.map(() => []);
    const size = (i: number) => Math.min(all.length, SIZE[GRADES[i]]);
    for (let k = 0; hands.some((x, i) => x.length < size(i)); k++) {
        const free = hands.filter((x, i) => x.length < size(i)).sort((a, b) => a.length - b.length)[0];
        // (with too few events to go round, one turns up twice, but never in the same place)
        for (let n = k; n < k + queue.length; n++) if (!free.includes(queue[n % queue.length])) {
            free.push(queue[n % queue.length]);
            break;
        }
    }
    return GRADES.map((grade, i) => {
        const events = hands[i];
        events.sort((a, b) => EVENT_ORDER.indexOf(a) - EVENT_ORDER.indexOf(b));
        const fits = (id: TwistId) => twist(id).fits?.(events) ?? true;
        const from = s.week === 1 ? gentle.slice(i).concat(gentle) : twists;
        const tw = from.find((id) => fits(id) && (events.length > 2 || (id !== "knockout" && id !== "sealed")))!;
        twists.splice(twists.indexOf(tw), 1);
        const field = shuffle(r, pool).slice(0, 7);
        // somebody with an opinion of you turns up for a grudge, and somebody who can stand you for a pair
        if (tw === "grudge") lead(field, pool, (id) => -(s.regard[id] ?? 0) + r());
        if (tw === "pairs") lead(field, pool, (id) => (s.regard[id] ?? 0) + r());
        const hour = twist(tw).hour;
        const start = Math.floor(r() * 3);
        const hours = events.map((_, k): MoodName => hour ?? (["day", "dusk", "night"] as const)[Math.min(2, start + k)]);
        const open = events.filter((id) => EVENT_INFOS[id].venue === "stadium");
        const wet = twist(tw).rain ? open : s.week > 1 && open.length && r() < 0.3 ? [open[Math.floor(r() * open.length)]] : [];
        return { name: (s.seed + s.week * 2 + i) % MEETINGS[grade].length, grade, events, twist: tw, hours, wet, field, place: PLACE[grade], interest: INTEREST[grade] };
    });
}

/** Puts whoever scores highest at the head of a field, swapping them in if need be. */
function lead(field: string[], pool: string[], score: (id: string) => number): void {
    const best = pool.map((id) => ({ id, n: score(id) })).sort((a, b) => b.n - a.n)[0].id;
    const at = field.indexOf(best);
    if (at >= 0) field.splice(at, 1);
    else field.pop();
    field.unshift(best);
}

// ------------------------------------------------------------------ the week itself

/** Yes or no to whoever is on the telephone. */
export function answerSponsor(s: SeasonSave, yes: boolean): void {
    if (!s.offer) return;
    s.called.push(s.offer);
    if (yes) s.sponsor = { id: s.offer, weeks: sponsor(s.offer).weeks };
    s.offer = null;
}

export function enter(s: SeasonSave, i: number): Meeting {
    const m = s.offers[i];
    s.meeting = m;
    s.legs = [];
    s.step = "meeting";
    return m;
}

const backer = (s: SeasonSave) => (s.sponsor ? sponsor(s.sponsor.id) : null);

/** The rules of the next event: the twist, the sponsor, and what everybody thinks of you. */
export function houseOf(s: SeasonSave, m: Meeting | null = s.meeting): House {
    const form: Record<string, number> = { "*": m ? STRENGTH[m.grade] : 0 };
    for (const [id, n] of Object.entries(s.regard)) if (n <= -2) form[id] = 0.03;
    if (m?.twist === "grudge") form[m.field[0]] = (form[m.field[0]] ?? 0) + 0.08;
    const own: House = { level: SLOTS[s.slot].level, form };
    // a week with the coach and people have heard; a week on the sofa and the rivals have relaxed
    const week: House = s.prep === "coach" ? { start: 1.5 } : s.prep === "rest" ? { form: { "*": -0.04 } } : {};
    return [(m && twist(m.twist).house) || {}, backer(s)?.house ?? {}, week].reduce(together, own);
}

/** The hour and the weather of an event, once a sponsor has had their say. */
export function outlook(s: SeasonSave, m: Meeting, i: number): { time: MoodName; rain: boolean } {
    const b = backer(s);
    return { time: b?.night ? "night" : m.hours[i], rain: EVENT_INFOS[m.events[i]].venue === "stadium" && (!!b?.rain || m.wet.includes(m.events[i])) };
}

/** Who is still in it: a knockout sends the bottom two home after every event. */
export function stillIn(s: SeasonSave): { you: boolean; rivals: string[] } {
    const m = s.meeting!;
    if (m.twist !== "knockout" || !s.legs.length) return { you: true, rivals: m.field };
    const order = s.legs[s.legs.length - 1].order;
    const kept = order.slice(0, Math.max(2, order.length - 2));
    return { you: kept.includes(YOU), rivals: m.field.filter((id) => kept.includes(id)) };
}

/** Points for a place in one event: eight for a win, one for eighth. */
const forPlace = (i: number) => Math.max(0, 8 - i);

/** The meeting as it stands: everybody who entered, best first. */
export function standing(s: SeasonSave): { id: string; points: number; with?: string }[] {
    const m = s.meeting;
    if (!m) return [];
    const sum: Record<string, number> = Object.fromEntries([YOU, ...m.field].map((id) => [id, 0]));
    s.legs.forEach((l, k) => l.order.forEach((id, i) => (sum[id] = (sum[id] ?? 0) + forPlace(i) * (m.twist === "double" && k === m.events.length - 1 ? 2 : 1))));
    // two and two: seven rivals and you make four pairs, and a pair is worth the pair of them
    if (m.twist === "pairs") {
        const names = [YOU, ...m.field];
        const both = Object.fromEntries(names.map((id, i) => [id, sum[id] + sum[names[i % 2 ? i - 1 : i + 1]]]));
        return names.map((id, i) => ({ id, points: both[id], with: names[i % 2 ? i - 1 : i + 1] })).sort((a, b) => b.points - a.points || (a.id === YOU ? -1 : b.id === YOU ? 1 : 0));
    }
    // (level on points: whoever did better in the last event, and you over anybody else)
    const latest = s.legs[s.legs.length - 1]?.order ?? [];
    return Object.entries(sum).map(([id, points]) => ({ id, points })).sort((a, b) => b.points - a.points || latest.indexOf(a.id) - latest.indexOf(b.id));
}

/** Your place in the meeting: a pair takes one between them. */
export function placeIn(s: SeasonSave): number {
    const table = standing(s);
    const at = table.findIndex((l) => l.id === YOU);
    return s.meeting?.twist === "pairs" ? Math.floor(at / 2) + 1 : at + 1;
}

/** One event has been run. */
export function bank(s: SeasonSave, order: string[], seen: Seen): Leg {
    const m = s.meeting!;
    const feud = m.field.some((id) => (s.regard[id] ?? 0) <= -2);
    const w = watched(seen, { twist: m.twist, sponsor: backer(s), again: s.last.includes(seen.event), feud, buzz: s.buzz, idea: twist(m.twist).interest });
    const leg: Leg = { event: seen.event, order, interest: w.total, reasons: w.reasons, bloopers: seen.bloopers, showtimes: seen.showtimes, record: seen.record };
    s.legs.push(leg);
    s.run[seen.event] = (s.run[seen.event] ?? 0) + 1;
    return leg;
}

export const meetingOver = (s: SeasonSave): boolean => !!s.meeting && (s.legs.length >= s.meeting.events.length || !stillIn(s).you);

/** What the viewers made of the evening: the average of it. */
export const interestOf = (s: SeasonSave): number => (s.legs.length ? Math.round(s.legs.reduce((n, l) => n + l.interest, 0) / s.legs.length) : 0);

/** The meeting is over: points for everybody, wherever they were, and a front page. */
export function closeMeeting(s: SeasonSave): Week {
    const m = s.meeting!;
    const table = standing(s);
    const place = placeIn(s);
    const b = backer(s);
    const pay = POINTS[m.grade];
    const pairs = m.twist === "pairs";
    let mine = pay[Math.min(7, pairs ? (place - 1) * 2 : place - 1)];
    // a grudge settled every time is worth a little something
    if (m.twist === "grudge" && s.legs.every((l) => l.order.indexOf(YOU) < l.order.indexOf(m.field[0]))) mine += 3;
    mine = Math.round(mine * (place === 1 ? (b?.win ?? 1) : (b?.other ?? 1)));
    for (const [i, l] of table.entries()) if (l.id !== YOU) s.table[l.id] += pay[Math.min(7, i)];
    s.table[YOU] += mine;
    // the others were at the other two meetings
    const r = luck(s, 2);
    const away = RIVALS.filter((x) => !m.field.includes(x.id)).sort((x, y) => strength(y.id) + r() * 0.8 - strength(x.id) - r() * 0.8);
    away.forEach((x, i) => (s.table[x.id] += ELSEWHERE[Math.min(4, i)]));
    // everybody notices who beat them
    for (const l of s.legs) if (l.order[0] !== YOU && l.order.indexOf(YOU) === 1) warm(s, l.order[0], 0.25);
    const other = s.offers.filter((o) => o.name !== m.name || o.grade !== m.grade).pop() ?? m;
    const interest = interestOf(s);
    const week: Week = { grade: m.grade, name: m.name, place, points: mine, interest, result: place <= m.place, ratings: interest >= m.interest, twist: m.twist, away: { rival: away[0].id, grade: other.grade, name: other.name } };
    s.weeks.push(week);
    s.last = m.events.slice(0, s.legs.length);
    s.buzz = 0;
    s.prep = null;
    const last = s.legs[s.legs.length - 1];
    const news = {
        record: s.legs.some((l) => l.record), won: place === 1, last: !pairs && place === 8, out: !stillIn(s).you && s.legs.length < m.events.length,
        bloopers: s.legs.reduce((n, l) => n + l.bloopers, 0), ratings: week.ratings, result: week.result, showtimes: s.legs.reduce((n, l) => n + l.showtimes, 0), rain: m.events.some((_, i) => outlook(s, m, i).rain),
        beat: neighbour(last, 1), beatenBy: neighbour(last, -1), twist: m.twist, big: m.grade === "big", top: rankOf(s) === 1,
        running: s.weeks.length - s.weeks.reduce((n, w, i) => (w.place === 1 ? n : i + 1), 0),
    };
    const fits = HEADLINES.map((_, i) => i).filter((i) => HEADLINES[i].if(news));
    s.headline = fits.find((i) => !s.told.includes(i)) ?? fits[0];
    s.told.push(s.headline);
    // the microphone: about whoever was next to you at the end
    const about = news.beat && (place <= 4 || !news.beatenBy) ? { rival: news.beat, if: "beat" as const } : { rival: news.beatenBy || news.beat, if: news.beatenBy ? ("beaten" as const) : ("beat" as const) };
    const options = QUESTIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.if === about.if);
    const unasked = options.filter(({ i }) => !s.asked.includes(i));
    const ask = unasked.length ? unasked : options;
    s.question = about.rival ? { q: ask[Math.floor(luck(s, 3)() * ask.length)].i, rival: about.rival } : null;
    if (s.question) s.asked.push(s.question.q);
    if (s.sponsor && --s.sponsor.weeks <= 0) s.sponsor = null;
    s.step = "paper";
    return week;
}

/** Whoever finished one behind you (1) or one ahead (-1). */
const neighbour = (l: Leg | undefined, side: 1 | -1): string => l?.order[l.order.indexOf(YOU) + side] ?? "";
/** How good a rival is all round. */
const strength = (id: string): number => {
    const a = RIVALS.find((r) => r.id === id)!.aptitude;
    return EVENT_ORDER.reduce((n, e) => n + (a[e] ?? 0), 0);
};

export function warm(s: SeasonSave, rival: string, by: number): void {
    s.regard[rival] = Math.max(-MOST_REGARD, Math.min(MOST_REGARD, (s.regard[rival] ?? 0) + by));
}

/** Something was said at the microphone. Manners make friends, and cheek makes viewers. */
export function say(s: SeasonSave, tone: Tone): void {
    if (!s.question || s.said) return;
    s.said = tone;
    if (tone === "kind") (warm(s, s.question.rival, 1), (s.buzz -= 3));
    else if (tone === "cheeky") (warm(s, s.question.rival, -1), (s.buzz += 4));
}

// ------------------------------------------------------------------ the post

/**
 * What is on the mat: three rivals with something to say, and something for a quiet evening. There is
 * time for two of them. A parcel is a pleasure, and takes no time at all.
 */
/**
 * Whatever has come. `nation` is the player's: the rival from there is never drawn against them, so has
 * nothing to think about them, and would hardly ever get a letter in edgeways without a head start.
 */
export function openPost(s: SeasonSave, nation?: string): string[] {
    const r = luck(s, 4);
    const parcels = parcelsDue(s);
    const writing = RIVALS.map((x) => x.id)
        .filter((id) => s.letters[id] < 2)
        // whoever has started a conversation goes on with it, and strong feelings write first
        .map((id) => ({ id, n: r() + s.letters[id] * 0.7 + Math.abs(s.regard[id] ?? 0) * 0.35 + (s.question?.rival === id ? 0.5 : 0) + (nation && RIVALS.find((x) => x.id === id)?.nation === nation ? 0.2 : 0) }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 3)
        .map((x) => x.id);
    s.step = "post";
    s.time = EVENINGS;
    return (s.post = [...parcels, ...writing, s.week % 3 === 0 ? "fete" : "coach", "rest"]);
}
/** Whoever has had two letters answered sends a parcel. */
export const parcelsDue = (s: SeasonSave): string[] => RIVALS.map((x) => x.id).filter((id) => s.letters[id] === 2);

export type Reply = "yes" | "no" | "won" | "lost" | "open" | "done";
/** Which of their letters this is: they want something, they want a race, or there is a parcel. */
export const chapter = (s: SeasonSave, id: string): 1 | 2 | 3 => Math.min(3, (s.letters[id] ?? 0) + 1) as 1 | 2 | 3;
export const friendly = (s: SeasonSave, id: string): boolean => (s.regard[id] ?? 0) > 0;

/** Answers something on the mat, and that is an evening gone. */
export function reply(s: SeasonSave, id: string, how: Reply): void {
    s.post = s.post.filter((x) => x !== id);
    if (how !== "open") s.time--;
    if (!ARCS[id]) {
        if (id === "fete") s.buzz += 6;
        else s.prep = id as "coach" | "rest";
        // (feet up means both feet, and both evenings)
        if (id === "rest") s.time = 0;
        return;
    }
    s.letters[id]++;
    if (how === "yes") (warm(s, id, 1), (s.buzz -= 3));
    else if (how === "no") (warm(s, id, -1), (s.buzz += 3));
    // win or lose, they think more of anybody who turned up; and a race with no love lost is worth watching
    else if (how === "won") ((s.table[YOU] += 4), (s.buzz += friendly(s, id) ? 2 : 6), warm(s, id, friendly(s, id) ? 0.5 : 1));
    else if (how === "lost") ((s.table[id] += 4), (s.buzz += friendly(s, id) ? 2 : 6), warm(s, id, 1));
    else if (how === "open" && !s.parcels.includes(id)) s.parcels.push(id);
}

export function nextWeek(s: SeasonSave, who: Entrant): void {
    s.week++;
    openWeek(s, who);
}

// ------------------------------------------------------------------ the end of it

/** The season's standings, best first. */
export function table(s: SeasonSave): { id: string; points: number }[] {
    return Object.entries(s.table).map(([id, points]) => ({ id, points })).sort((a, b) => b.points - a.points || (a.id === YOU ? -1 : b.id === YOU ? 1 : a.id.localeCompare(b.id)));
}
export const rankOf = (s: SeasonSave, id = YOU): number => table(s).findIndex((l) => l.id === id) + 1;
/** The season's average, as the Controller sees it. */
export const averageOf = (s: SeasonSave): number => (s.weeks.length ? Math.round(s.weeks.reduce((n, w) => n + w.interest, 0) / s.weeks.length) : 0);

/** How you come to be at the Games: by right, by popular demand, or because of the prawns. */
export const invitation = (s: SeasonSave): "table" | "viewers" | "late" => (rankOf(s) <= INVITED ? "table" : averageOf(s) >= LOVED ? "viewers" : "late");

/** The seven who will be at the Games with you: the best of the rest. */
export const gamesField = (s: SeasonSave, nation: string): string[] => table(s).map((l) => l.id).filter((id) => id !== YOU && RIVALS.find((r) => r.id === id)?.nation !== nation).slice(0, 7);

/** The Games are over, and so is the season. */
export function finish(s: SeasonSave, place: number): Ending {
    s.final = place;
    s.games = null;
    s.step = "over";
    const loved = averageOf(s) >= LOVED;
    return (s.ending = place === 1 ? (loved ? "both" : "champion") : loved ? "darling" : "neither");
}

/** A season read back from a save: whole, or not at all. */
export function readSeason(v: unknown): SeasonSave | null {
    const s = v as SeasonSave;
    const num = (n: unknown, lo: number, hi: number) => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
    const event = (e: unknown) => EVENT_ORDER.includes(e as EventId);
    const cast = new Set(RIVALS.map((r) => r.id));
    const who = (id: unknown) => id === YOU || cast.has(id as string);
    const meeting = (m: Meeting) => !!m && GRADES.includes(m.grade) && num(m.name, 0, MEETINGS[m.grade].length - 1) && Array.isArray(m.events) && m.events.length > 0 && m.events.every(event) && TWIST_IDS.includes(m.twist) && Array.isArray(m.hours) && m.hours.length === m.events.length && Array.isArray(m.wet) && m.wet.every(event) && Array.isArray(m.field) && m.field.length === 7 && m.field.every((id) => cast.has(id)) && num(m.place, 1, 8) && num(m.interest, 0, 200);
    const leg = (l: Leg) => !!l && event(l.event) && Array.isArray(l.order) && l.order.length > 1 && l.order.every(who) && num(l.interest, 0, 400) && Array.isArray(l.reasons);
    const book = (d: unknown) => !!d && typeof d === "object" && Object.values(d).every((n) => num(n, -10, 1e5));
    try {
        const ok = !!s && typeof s === "object" && num(s.seed, 0, 2 ** 53) && num(s.slot, 0, SLOTS.length - 1) && num(s.week, 1, WEEKS) && ["desk", "meeting", "paper", "post", "games", "over"].includes(s.step) &&
            Array.isArray(s.offers) && s.offers.every(meeting) && (s.meeting === null || meeting(s.meeting)) && Array.isArray(s.legs) && s.legs.every(leg) && Array.isArray(s.weeks) && s.weeks.length < WEEKS && book(s.table) && num(s.table[YOU], 0, 1e5) && book(s.regard) && book(s.letters) &&
            [...cast].every((id) => id in s.table && id in s.regard && id in s.letters) && (s.sponsor === null || SPONSOR_IDS.includes(s.sponsor?.id)) && (s.offer === null || SPONSOR_IDS.includes(s.offer)) && Array.isArray(s.called) && Array.isArray(s.last) && Array.isArray(s.post) && s.post.every((id) => cast.has(id) || ["coach", "fete", "rest"].includes(id)) && num(s.time, 0, EVENINGS) && [null, "coach", "rest"].includes(s.prep) && Array.isArray(s.parcels) && num(s.buzz, -100, 100) &&
            (s.question === null || (num(s.question.q, 0, QUESTIONS.length - 1) && cast.has(s.question.rival))) && num(s.headline, 0, HEADLINES.length - 1) && Array.isArray(s.told) && Array.isArray(s.asked) && s.weeks.every((w) => GRADES.includes(w.grade) && GRADES.includes(w.away?.grade) && cast.has(w.away.rival) && num(w.away.name, 0, MEETINGS[w.away.grade].length - 1)) && !!s.run &&
            // (a step needs what it stands on)
            (!["meeting", "paper"].includes(s.step) || !!s.meeting) && (s.step !== "desk" || s.offers.length === 3);
        return ok ? s : null;
    } catch {
        return null;
    }
}
