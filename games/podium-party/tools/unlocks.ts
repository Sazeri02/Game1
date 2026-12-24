// When does each unlock arrive? Plays a few hundred careers on paper, for somebody new to it, somebody
// ordinary and somebody good, and lists the hour each thing turns up and what a sitting brings.
//   node tools/unlocks.mjs [--careers 300] [--csv]
//
// Measured: how often each note, each of Babs's and each blooper comes up, and where they finish, for three
// spreads of timing error (tools/reach.mjs --rivals 7 with --slop 20,45,90; kept in tools/lib/rates.json);
// how long each event takes (LENGTH in game/playlist.ts); the Season's own rules, which are run as they are.
// Assumed, and only a person can say: the sittings (below), how much dawdling there is between things, and
// how quickly anybody gets better. A bot only ever goes wrong by mistiming. People also do it to see what
// happens, once they have found the bloopers book: --larks 0.1 has one event in ten go wrong on purpose.
import { readFileSync } from "node:fs";
import { NATIONS } from "../src/game/nations";
import { LENGTH } from "../src/game/playlist";
import { routeOf } from "../src/game/circuitRules";
import { LIST, NOTES } from "../src/game/notes";
import { EVENT_ORDER, type EventId } from "../src/game/types";
import { UNLOCKS, WAYS, got, type Unlock } from "../src/game/unlocks";
import * as S from "../src/game/season/season";
import type { Seen } from "../src/game/season/audience";
import type { SaveData } from "../src/game/save";
import { BLOOPERS, type BlooperId } from "../src/game/bloopers";

interface Rate { mid: number | null; runs: number; notes: Record<string, number>; fell: Record<string, number>; ranks: Record<string, number> }
type Rates = Partial<Record<EventId, Record<string, { dry: Rate }>>>;
const rates = JSON.parse(readFileSync(process.env.RATES!, "utf8")) as { usual: Rates; bold: Rates };

/** Minutes. Three sittings in four start with the day's circuit and go on to a week of the Season; the fourth is a party. */
const SITTING = 45;
const PARTY_EVERY = 4;
/** How many events go wrong on purpose. */
const larks = (): number => arg("larks", 0);
/** Every tenth of a second of error taken off by practice is gone in about this many hours. */
const HALF_LIFE = 6;
const PEOPLE = {
    weak: { start: 95, end: 55, dawdle: 1.35, bold: 0.2 },
    average: { start: 60, end: 32, dawdle: 1.2, bold: 0.35 },
    strong: { start: 34, end: 20, dawdle: 1.05, bold: 0.55 },
} as const;
type Kind = keyof typeof PEOPLE;
/** Around every event: the card, the wipe, the results. Between events of a week: the desk, the post, the paper. */
const AROUND = 0.75;
const DESK = 4.4;

const arg = (name: string, def: number) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? Number(process.argv[i + 1]) : def;
};
function rng(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 2 ** 32;
    };
}

/** The share of runs in which something happened, for hands `ms` out, between the three that were measured. */
function share(id: EventId, ms: number, bold: boolean, of: (r: Rate) => number): number {
    const table = rates[bold ? "bold" : "usual"][id] ?? rates.usual[id];
    if (!table) return 0;
    const at = [20, 45, 90].map((x) => (table[x] ? of(table[x].dry) / table[x].dry.runs : 0));
    const x = Math.min(90, Math.max(20, ms));
    return x < 45 ? at[0] + ((at[1] - at[0]) * (x - 20)) / 25 : at[1] + ((at[2] - at[1]) * (x - 45)) / 45;
}

type Career = Pick<SaveData, "notes" | "ticks" | "career" | "bloopers" | "seasons" | "circuit">;

function career(who: Kind, seed: number, hours: number): { at: Map<string, number>; sittings: number[]; events: number } {
    const r = rng(seed * 7919 + 13);
    for (let i = 0; i < 9; i++) r();
    const p = PEOPLE[who];
    const d = {
        notes: {}, ticks: {}, career: { events: 0, parties: 0 }, bloopers: [], circuit: { completed: 0 },
        seasons: { weeks: 0, finished: [0, 0, 0, 0], won: [0, 0, 0, 0], best: 0, parcels: [] },
    } as unknown as Career;
    const at = new Map<string, number>();
    let min = 0;
    const hands = () => p.end + (p.start - p.end) * 0.5 ** (min / 60 / HALF_LIFE);
    const look = () => {
        for (const u of UNLOCKS) if (!at.has(u.id) && got(d, u)) at.set(u.id, min / 60);
    };
    /** One event: how long it took, where they came, and whatever came of it. */
    const event = (id: EventId, crowd = 0): number => {
        const ms = hands();
        const listed = NOTES[id].every((n) => d.notes[id]?.includes(n.id));
        const bold = r() < p.bold || listed;
        min += (LENGTH[id][crowd] / 60) * (1 + (p.dawdle - 1) / 2) + AROUND * p.dawdle;
        d.career.events++;
        const book = listed ? (d.ticks[id] ??= []) : (d.notes[id] ??= []);
        for (const n of (listed ? LIST : NOTES)[id]) if (!book.includes(n.id) && r() < share(id, ms, bold, (x) => x.notes[`${listed ? "+" : "*"}${n.id}`] ?? 0)) book.push(n.id);
        const ways = new Set([20, 45, 90].flatMap((s) => Object.keys(rates[bold ? "bold" : "usual"][id]?.[s]?.dry.fell ?? {})));
        for (const b of ways) if (!d.bloopers.includes(b as BlooperId) && r() < share(id, ms, bold, (x) => x.fell[b] ?? 0)) d.bloopers.push(b as BlooperId);
        if (r() < larks()) {
            const fresh = Object.keys(BLOOPERS).filter((b) => BLOOPERS[b as BlooperId].event === id && !d.bloopers.includes(b as BlooperId));
            if (fresh.length) d.bloopers.push(fresh[Math.floor(r() * fresh.length)] as BlooperId);
        }
        look();
        let left = r();
        for (let rank = 1; rank < 8; rank++) if ((left -= share(id, ms, bold, (x) => x.ranks[rank] ?? 0)) <= 0) return rank;
        return 8;
    };
    const me: S.Entrant = { nation: NATIONS[0].code } as S.Entrant;
    let season = S.newSeason(1, seed, me);
    const week = () => {
        const s = season;
        if (s.step === "games") {
            // the Games themselves: everything, once
            let points = 0;
            for (const id of EVENT_ORDER) points += event(id);
            min += DESK * p.dawdle;
            // (the table's winner averages about second)
            const place = Math.max(1, Math.round(points / EVENT_ORDER.length) - 1);
            d.seasons.weeks++;
            d.seasons.finished[1]++;
            if (place === 1) d.seasons.won[1]++;
            look();
            season = S.newSeason(1, seed + d.seasons.finished[1] * 31, me);
            return;
        }
        if (s.offer) S.answerSponsor(s, r() < 0.6);
        const m = S.enter(s, Math.min(2, Math.floor(r() * 3)));
        while (!S.meetingOver(s)) {
            const { rivals } = S.stillIn(s);
            const id = m.events[s.legs.length];
            const rank = Math.min(rivals.length + 1, event(id));
            const order = rivals.slice().sort(() => r() - 0.5);
            order.splice(rank - 1, 0, S.YOU);
            const facts: Seen = { event: id, rank, of: order.length, blank: false, close: r() < 0.3, record: false, best: r() < 0.3, showtimes: r() < 0.5 ? 1 : 0, peak: 3, showboat: r() < 0.15, bloopers: r() < 0.2 ? 1 : 0, wet: false };
            S.bank(s, order, facts);
        }
        S.closeMeeting(s);
        if (s.question) S.say(s, (["kind", "cheeky", "plain"] as const)[Math.floor(r() * 3)]);
        for (const id of S.openPost(s, me.nation).filter((x) => S.chapter(s, x) === 3)) {
            S.reply(s, id, "open");
            if (!d.seasons.parcels.includes(id)) d.seasons.parcels.push(id);
        }
        const letter = s.post[0];
        S.reply(s, letter, S.chapter(s, letter) === 1 ? "yes" : r() < 0.55 ? "won" : "lost");
        const other = s.post.find((x) => x === "coach" || x === "fete");
        if (other) S.reply(s, other, "done");
        S.nextWeek(s, me);
        d.seasons.weeks++;
        min += DESK * p.dawdle;
        look();
    };
    const sittings: number[] = [];
    for (let n = 1; min < hours * 60; n++) {
        const before = at.size;
        const end = min + SITTING;
        if (n % PARTY_EVERY === 0) {
            for (let i = 0; i < 7; i++) event(EVENT_ORDER[Math.floor(r() * EVENT_ORDER.length)], 1);
            min += 5;
            d.career.parties++;
            look();
        } else {
            for (const id of routeOf(seed * 40 + n).events) event(id);
            d.circuit.completed++;
            look();
            while (min < end) week();
        }
        sittings.push(at.size - before);
    }
    return { at, sittings, events: d.career.events };
}

const N = arg("careers", 300);
const HOURS = 40;
const mid = (list: number[]) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
const all = Object.fromEntries((Object.keys(PEOPLE) as Kind[]).map((k) => [k, Array.from({ length: N }, (_, i) => career(k, i + 1, HOURS))])) as Record<Kind, ReturnType<typeof career>[]>;
const when = (k: Kind, u: Unlock): number => mid(all[k].map((c) => c.at.get(u.id) ?? Infinity));
const show = (h: number) => (isFinite(h) ? h.toFixed(1) : `${HOURS}+`).padStart(8);
const rows = UNLOCKS.map((u) => ({ u, at: (["weak", "average", "strong"] as const).map((k) => when(k, u)) })).sort((a, b) => a.at[1] - b.at[1] || a.at[2] - b.at[2]);
if (process.argv.includes("--csv")) {
    console.log("unlock,kind,for,weak,average,strong");
    for (const { u, at } of rows) console.log([JSON.stringify(u.name), u.kind, JSON.stringify(WAYS[u.track][u.need === 1 ? 0 : 1].replace("{n}", String(u.need)).replace("{rival}", u.from ?? "")), ...at.map((h) => (isFinite(h) ? h.toFixed(1) : `${HOURS}+`))].join(","));
} else {
    console.log(`Hours played when it turns up (middle of ${N} careers each)\n`);
    console.log(`${"".padEnd(28)}${"for".padEnd(46)}${"weak".padStart(8)}${"average".padStart(8)}${"strong".padStart(8)}`);
    for (const { u, at } of rows) console.log(`${u.name.padEnd(28)}${WAYS[u.track][u.need === 1 ? 0 : 1].replace("{n}", String(u.need)).replace("{rival}", u.from ?? "").padEnd(46)}${at.map(show).join("")}`);
    const first = Math.floor((10 * 60) / SITTING);
    console.log(`\nIn the first ten hours (${first} sittings of ${SITTING} minutes):`);
    for (const k of Object.keys(PEOPLE) as Kind[]) {
        const c = all[k];
        const withNew = c.reduce((n, x) => n + x.sittings.slice(0, first).filter((s) => s > 0).length, 0) / c.length;
        const things = c.reduce((n, x) => n + [...x.at.values()].filter((h) => h <= 10).length, 0) / c.length;
        const dry = c.reduce((n, x) => {
            let run = 0;
            let worst = 0;
            for (const s of x.sittings.slice(0, first)) worst = Math.max(worst, (run = s ? 0 : run + 1));
            return n + worst;
        }, 0) / c.length;
        console.log(`  ${k.padEnd(8)} something new in ${withNew.toFixed(1)} of ${first}; ${things.toFixed(1)} of ${UNLOCKS.length} things in all; longest wait ${dry.toFixed(1)} sittings; everything by ${show(mid(c.map((x) => (x.at.size === UNLOCKS.length ? Math.max(...x.at.values()) : Infinity)))).trim()} h`);
    }
}
