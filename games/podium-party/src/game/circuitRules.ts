import { t, tr } from "../text/t";
import type { ICONS } from "../ui/icons";
import type { Broadcast } from "../engine/look";
import { AIMS, REACH, type Way } from "./circuitMarks";
import type { House } from "./season/house";
import { EVENT_INFOS, EVENT_ORDER, type EventId } from "./types";

// The Sunset Circuit: three events a day, the same three for everybody, worked out from the date and
// nothing else. Pure logic: tests/circuit.test.ts goes through a year of them.

/** Which way of making routes a card or a score belongs to. It goes up whenever the same day would come out differently. */
export const ROUTES = 2 * 100 + EVENT_ORDER.length;
export const circuitDay = () => Math.floor(Date.now() / 86_400_000);
export const LEGS = 3;
export type Hour = "day" | "dusk" | "night";
export const TIERS = [tr("Bronze"), tr("Silver"), tr("Gold")] as const;
export type Tier = (typeof TIERS)[number];
export const AWARDS: Record<Tier, number> = { Bronze: 100, Silver: 250, Gold: 500 };
/** What a whole circuit has to come to for its own medal. */
export const CIRCUIT_MEDALS = [300, 700, 1200] as const;

// ------------------------------------------------------------------ the rule of the day

export interface DailyRule {
    name: string;
    what: string;
    icon: keyof typeof ICONS;
    house?: House;
    /** what it does to the marks people make, and so to the targets */
    way?: Way;
    /** rain on everything with no roof, or one hour for all of it */
    rain?: true;
    hour?: Hour;
    /** the picture comes out some other way */
    look?: Broadcast;
    mirror?: true;
    /** each event's points are worth this many times over, and whether anything can be doubled */
    worth?: readonly [number, number, number];
    noDouble?: true;
    fits?: (events: readonly EventId[]) => boolean;
}

const THREE_GOES: readonly EventId[] = ["longJump", "javelin", "hammer", "poleVault", "highJump", "weightlifting", "dive"];
const outdoors = (id: EventId) => EVENT_INFOS[id].venue === "stadium";

export const RULES = {
    fast: { name: tr("The tape runs fast"), what: tr("Everything is a little quicker than it should be."), icon: "stopwatch", house: { pace: 1.1 }, way: "fast" },
    storm: { name: tr("Storm warning"), what: tr("Rain on everything that has no roof."), icon: "rain", rain: true, fits: (e) => e.filter(outdoors).length > 1 },
    finale: { name: tr("Double or nothing much"), what: tr("The last event is worth twice as much."), icon: "star", worth: [1, 1, 2] },
    fine: { name: tr("Fine margins"), what: tr("Timing is tighter. The targets have been let out to match."), icon: "medal", house: { window: 0.82 }, way: "fine" },
    mirror: { name: tr("The slide is in backwards"), what: tr("The picture is the wrong way round. The buttons are not."), icon: "retry", mirror: true, fits: (e) => !e.includes("archery") },
    oneGo: { name: tr("One go each"), what: tr("The coach leaves early. One attempt instead of three."), icon: "flag", house: { attempts: 1 }, way: "oneGo", fits: (e) => e.filter((id) => THREE_GOES.includes(id)).length > 1 },
    roar: { name: tr("Full house"), what: tr("The crowd warms up twice as fast, and forgets just as quickly."), icon: "cheer", house: { gain: 1.8, fade: 5 }, way: "roar" },
    oldSet: { name: tr("The colour set is at the mender’s"), what: tr("Today comes to you on the old one."), icon: "film", look: "oldSet" },
    slow: { name: tr("The tape has stretched"), what: tr("Everything is a little slower. The targets are not fooled."), icon: "stopwatch", house: { pace: 0.92 }, way: "slow" },
    foam: { name: tr("Fancy dress"), what: tr("Everybody has to wear the heads. You as well."), icon: "hat", house: { heads: "all" } },
    noDouble: { name: tr("The double has been mislaid"), what: tr("Nothing can be doubled. Everything is worth half as much again."), icon: "crossed", worth: [1.5, 1.5, 1.5], noDouble: true },
    hush: { name: tr("Quiet, please"), what: tr("The neighbours have complained. The crowd is slow to start."), icon: "muted", house: { gain: 0.6 }, way: "hush" },
    kind: { name: tr("Kind clocks"), what: tr("Timing is wider. The targets noticed."), icon: "check", house: { window: 1.22 }, way: "kind" },
    late: { name: tr("After the news"), what: tr("All of it under the lights."), icon: "night", hour: "night" },
} as const satisfies Record<string, DailyRule>;
export type RuleId = keyof typeof RULES;
export const RULE_IDS = Object.keys(RULES) as RuleId[];

// ------------------------------------------------------------------ the route of the day

export interface Route {
    day: number;
    events: EventId[];
    hours: Hour[];
    wet: boolean[];
    rule: RuleId;
}

/** The same numbers for the same words, everywhere. */
function dice(seed: number): () => number {
    let s = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) | 0;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let x = Math.imul(s ^ (s >>> 15), 1 | s);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffled<T>(r: () => number, from: readonly T[]): T[] {
    const out = [...from];
    for (let i = out.length - 1; i > 0; i--) {
        const k = Math.floor(r() * (i + 1));
        [out[i], out[k]] = [out[k], out[i]];
    }
    return out;
}

/** What sort of thing an event is: a day should not be three of the same. */
const SORT: Record<EventId, "run" | "throw" | "jump" | "water" | "aim"> = { sprint: "run", hurdles: "run", relay: "run", longJump: "jump", poleVault: "jump", highJump: "jump", trampoline: "jump", javelin: "throw", hammer: "throw", weightlifting: "throw", swim: "water", dive: "water", archery: "aim", clays: "aim" };

interface Page {
    events: readonly EventId[];
    rule: RuleId;
}

/**
 * Every three events there are, in an order of their own: neighbours have as little in common as can
 * be managed, and each falls on a day whose rule suits it. It goes round again after months, not weeks.
 */
function programme(): readonly Page[] {
    const all: EventId[][] = [];
    for (let a = 0; a < EVENT_ORDER.length; a++)
        for (let b = a + 1; b < EVENT_ORDER.length; b++)
            for (let c = b + 1; c < EVENT_ORDER.length; c++) {
                const three = [EVENT_ORDER[a], EVENT_ORDER[b], EVENT_ORDER[c]];
                if (EVENT_ORDER.length <= LEGS || new Set(three.map((id) => SORT[id])).size > 1) all.push(three);
            }
    const r = dice(1976);
    const rules = RULE_IDS.filter((id) => all.some((three) => (RULES[id] as DailyRule).fits?.(three) ?? true));
    let left = shuffled(r, all);
    // (as many as make whole rounds of the rules; with only one route there is, every day has it)
    const days = Math.max(1, Math.floor(all.length / rules.length)) * rules.length;
    const out: Page[] = [];
    // (each half of the rules is dealt out in a new order every time round: a rule keeps at least a
    // week away from itself, and does not end up belonging to Tuesdays)
    const half = Math.floor(rules.length / 2);
    let deck: RuleId[] = [];
    for (let i = 0; i < days; i++) {
        if (!deck.length) deck = [...shuffled(r, rules.slice(0, half)), ...shuffled(r, rules.slice(half))];
        const id = deck.shift()!;
        const rule: DailyRule = RULES[id];
        const near = [out[i - 1], out[i - 2], out[i - 3]];
        let best = -1;
        let least = Infinity;
        for (const [k, three] of left.entries()) {
            let cost = rule.fits && !rule.fits(three) ? 1000 : 0;
            for (const [n, other] of near.entries()) if (other) cost += [16, 5, 2][n] * three.filter((e) => other.events.includes(e)).length ** 2;
            // three different sorts of thing is better than two; and the awkward rules' own events are kept for them
            cost += 4 * (3 - new Set(three.map((e) => SORT[e])).size);
            if (cost < least) ((least = cost), (best = k));
        }
        out.push({ events: left[best], rule: id });
        if (all.length > rules.length) left = left.filter((_, k) => k !== best);
    }
    return out;
}
let printed: readonly Page[] | null = null;

/** The sun only ever goes down. Where in the evening a circuit starts and ends is the day's own business. */
const EVENINGS: readonly (readonly [Hour, Hour, Hour])[] = [["day", "dusk", "night"], ["day", "day", "dusk"], ["dusk", "dusk", "night"], ["day", "dusk", "dusk"], ["dusk", "night", "night"], ["day", "night", "night"]];
const SHOWER = 0.22;

const known = new Map<number, Route>();
/** Three events, what the sky is doing, and one rule that is not as usual. */
export function routeOf(day: number): Route {
    let route = known.get(day);
    if (route) return route;
    printed ??= programme();
    const today = printed[((day % printed.length) + printed.length) % printed.length];
    const rule: DailyRule = RULES[today.rule];
    const r = dice(day * 7919);
    const events = shuffled(r, today.events);
    const hours = rule.hour ? [rule.hour, rule.hour, rule.hour] : [...EVENINGS[Math.floor(r() * EVENINGS.length)]];
    const wet = events.map((e) => {
        const shower = r() < SHOWER;
        return outdoors(e) && (rule.rain ?? shower);
    });
    route = { day, events, hours, wet, rule: today.rule };
    if (known.size > 60) known.clear();
    known.set(day, route);
    return route;
}
export const dailyEvents = (day: number): EventId[] => routeOf(day).events;
export const ruleOf = (day: number): DailyRule => RULES[routeOf(day).rule];

// ------------------------------------------------------------------ targets

const LOW = (id: EventId) => EVENT_INFOS[id].better === "low";
/** What a target is rounded to, so that it can be read out. */
const STEP: Record<EventId, number> = { sprint: 0.05, hurdles: 0.1, longJump: 0.05, javelin: 0.5, hammer: 0.5, poleVault: 0.05, highJump: 0.02, trampoline: 1, clays: 2, weightlifting: 5, swim: 0.1, dive: 5, archery: 1, relay: 0.1 };

/** How much further or faster people go in these conditions than on an ordinary dry day. */
function stretch(id: EventId, leg: number, route: Route): number {
    const of = REACH[id];
    const way = (RULES[route.rule] as DailyRule).way;
    return (route.wet[leg] ? (of.wet ?? 1) : 1) * (way ? (of[way] ?? 1) : 1);
}

/** The mark asked for: the usual one, moved by whatever the day does to everybody. */
export function targetMark(day: number, leg: number, tier: Tier): number {
    const route = routeOf(day);
    const id = route.events[leg];
    const mark = AIMS[id][TIERS.indexOf(tier)] * stretch(id, leg, route);
    // (rounded in the player's favour)
    const n = mark / STEP[id];
    return Number(((LOW(id) ? Math.ceil(n - 1e-6) : Math.floor(n + 1e-6)) * STEP[id]).toFixed(2));
}

/** The best there is to be had on the day: a perfect evening, from somebody who never misses. */
export const bestMark = (day: number, leg: number): number => {
    const route = routeOf(day);
    const id = route.events[leg];
    return REACH[id].best * stretch(id, leg, route);
};

/** Whether anybody could have made that mark at all. What is not possible is not put on a board, or read off one. */
export function possible(id: EventId, mark: number): boolean {
    if (!Number.isFinite(mark) || mark < 0) return false;
    // (a little over the most the bot has ever managed with every gamble taken; sixty is sixty)
    const { most } = REACH[id];
    return LOW(id) ? mark >= most * 0.96 : mark <= most * (id === "archery" ? 1 : 1.05);
}

// ------------------------------------------------------------------ points

export interface CircuitLeg {
    tier: Tier;
    boost: boolean;
    mark: number | null;
}

/** Up to this many on top for how well a target was met: the difference between two people who both met it. */
const POLISH = 100;

export function circuitPoints(day: number, leg: number, { tier, boost, mark }: CircuitLeg): number {
    if (mark == null || !Number.isFinite(mark)) return 0;
    const id = routeOf(day).events[leg];
    const target = targetMark(day, leg, tier);
    // Judge the printed time/mark. A time showing 10.20 must qualify for ≤ 10.20.
    const value = Number(mark.toFixed(2));
    if (LOW(id) ? value > target : value < target) return 0;
    const rule = ruleOf(day);
    const easy = targetMark(day, leg, tr("Bronze"));
    const polish = Math.round(POLISH * Math.min(1, Math.max(0, (value - easy) / (bestMark(day, leg) - easy))));
    return AWARDS[tier] * (rule.worth?.[leg] ?? 1) * (boost ? 2 : 1) + polish;
}

/** The most a day can come to. */
export function mostPoints(day: number): number {
    const { worth = [1, 1, 1], noDouble } = ruleOf(day);
    return AWARDS.Gold * (worth[0] + worth[1] + worth[2] + (noDouble ? 0 : Math.max(...worth))) + LEGS * POLISH;
}

// ------------------------------------------------------------------ the card

export interface Streak {
    /** days in the run, and the longest there has been */
    n: number;
    longest: number;
    /** the last day a circuit was finished */
    last: number;
    /** a day in this run was missed, and let off */
    spared: boolean;
}

export interface CircuitSave {
    day: number;
    routes: number;
    legs: CircuitLeg[];
    /** wider timing or a slower clock was on for part of it: it counts at home, and goes on no board */
    helped: boolean;
    best: number | null;
    record: number;
    completed: number;
    streak: Streak;
    /** this week's best scores, Monday first */
    week: { id: number; days: number[] };
}

const whole = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);
/** Weeks begin on a Monday. (The first day there was, was a Thursday.) */
export const weekOf = (day: number): number => Math.floor((day + 3) / 7);
export const weekday = (day: number): number => (((day + 3) % 7) + 7) % 7;
/** The best five of the seven. */
export const weekScore = (days: readonly number[]): number => [...days].sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0);

export function dailyCard(day: number, last?: Partial<CircuitSave>): CircuitSave {
    const s = (last?.streak ?? {}) as Partial<Streak>;
    const w = (last?.week ?? {}) as Partial<CircuitSave["week"]>;
    const mine = w.id === weekOf(day) && Array.isArray(w.days) && w.days.length === 7;
    const n = Math.min(whole(s.n), 1e5);
    const card: CircuitSave = {
        day, routes: ROUTES, legs: [], helped: false, best: null, record: whole(last?.record), completed: whole(last?.completed),
        streak: { n, longest: Math.max(n, whole(s.longest)), last: whole(s.last) <= day ? whole(s.last) : 0, spared: s.spared === true && n > 0 },
        week: { id: weekOf(day), days: mine ? w.days!.map((x, i) => Math.min(whole(x), mostPoints(day - weekday(day) + i))) : [0, 0, 0, 0, 0, 0, 0] },
    };
    // (a card from before the routes changed was run on three other events)
    if (last?.day !== day || last.routes !== ROUTES) return card;
    if (last.best != null) card.best = Math.min(whole(last.best), mostPoints(day));
    if (!Array.isArray(last.legs) || last.legs.length > LEGS) return card;
    const valid = last.legs.every((leg) => leg && TIERS.includes(leg.tier) && typeof leg.boost === "boolean" && (leg.mark === null || Number.isFinite(leg.mark)));
    if (valid && last.legs.filter((leg) => leg.boost).length <= (ruleOf(day).noDouble ? 0 : 1)) ((card.legs = [...last.legs]), (card.helped = last.helped === true));
    return card;
}

export const circuitTotal = (card: Pick<CircuitSave, "day" | "legs">): number => card.legs.reduce((sum, leg, i) => sum + circuitPoints(card.day, i, leg), 0);

/** The run of days, once today's is done. One missed day is let off; two, and it starts again. */
export function keepUp(s: Streak, day: number): Streak {
    if (s.last === day) return s;
    const gap = day - s.last;
    const on = s.n > 0 && gap > 0 && gap <= 2;
    const n = on ? s.n + 1 : 1;
    return { n, longest: Math.max(n, s.longest), last: day, spared: on && (s.spared || gap === 2) };
}
/** Whether the run is still going, today's circuit or no. */
export const running = (s: Streak, today: number): number => (today - s.last <= 2 ? s.n : 0);

/** Only a completed result spends the double. Quitting, practice and reloads cost nothing. */
export function bankLeg(card: CircuitSave, leg: CircuitLeg): number {
    if (card.legs.length === LEGS || (leg.boost && (ruleOf(card.day).noDouble || card.legs.some((l) => l.boost)))) throw new Error("Invalid circuit entry");
    card.legs.push(leg);
    const total = circuitTotal(card);
    if (card.legs.length === LEGS) {
        card.best = Math.max(total, card.best ?? 0);
        card.record = Math.max(total, card.record);
        card.completed++;
        card.streak = keepUp(card.streak, card.day);
        if (card.week.id === weekOf(card.day)) card.week.days[weekday(card.day)] = Math.max(total, card.week.days[weekday(card.day)]);
    }
    return total;
}

// ------------------------------------------------------------------ what goes up with a score, and what is believed

/** The card as a leaderboard keeps it beside the score: enough to add it up again. */
export const packCard = (card: Pick<CircuitSave, "legs">): number[] => [ROUTES, ...card.legs.flatMap((l) => [TIERS.indexOf(l.tier) * 2 + (l.boost ? 1 : 0), l.mark === null ? -1 : Math.round(l.mark * 100)])];

export function unpackCard(details: readonly number[]): CircuitLeg[] | null {
    if (details[0] !== ROUTES || details.length < 1 + 2 * LEGS) return null;
    const legs = Array.from({ length: LEGS }, (_, i): CircuitLeg => {
        const [how, mark] = details.slice(1 + 2 * i);
        return { tier: TIERS[how >> 1], boost: (how & 1) === 1, mark: mark < 0 ? null : mark / 100 };
    });
    return legs.every((l) => l.tier) && legs.filter((l) => l.boost).length <= 1 ? legs : null;
}

/** Adds a score up again from what came with it. A mark nobody could make, or a sum that is not the sum, is nobody's score. */
export function honest(day: number, score: number, details: readonly number[]): boolean {
    const legs = unpackCard(details);
    if (!legs || (ruleOf(day).noDouble && legs.some((l) => l.boost))) return false;
    const { events } = routeOf(day);
    return legs.every((l, i) => l.mark === null || possible(events[i], l.mark)) && circuitTotal({ day, legs }) === score;
}

/** The same for a week: five days' worth, none of them more than the day had in it. */
export const honestWeek = (id: number, score: number, days: readonly number[]): boolean =>
    days.length >= 7 && days.slice(0, 7).every((n, i) => Number.isSafeInteger(n) && n >= 0 && n <= mostPoints(id * 7 - 3 + i)) && weekScore(days.slice(0, 7)) === score;
