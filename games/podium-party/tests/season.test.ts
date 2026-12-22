import assert from "node:assert/strict";
import test from "node:test";
import { rng } from "../src/characters/appearance";
import { RIVALS } from "../src/game/rivals";
import { EVENT_INFOS, EVENT_ORDER } from "../src/game/types";
import { ARCS, regardName } from "../src/game/season/arcs";
import { together } from "../src/game/season/house";
import * as S from "../src/game/season/season";
import { SPONSORS, SPONSOR_IDS } from "../src/game/season/sponsors";
import { HEADLINES, MEETINGS, OPENINGS, QUESTIONS, SLOTS, type Tone } from "../src/game/season/story";
import { TWISTS, TWIST_IDS } from "../src/game/season/twists";
import type { Seen } from "../src/game/season/audience";

const who = { nation: "GBR" };

/** Plays a whole season on paper: `skill` is how good the player is, 0 to 1. */
function play(seed: number, skill: number, opts: { tone?: Tone; grade?: number; sponsors?: boolean; yes?: boolean } = {}) {
    const r = rng(seed + 99);
    const s = S.newSeason(1, seed, who);
    const seen: { meetings: S.Meeting[]; posts: string[][] } = { meetings: [], posts: [] };
    while (s.step !== "games") {
        assert.deepEqual(S.readSeason(JSON.parse(JSON.stringify(s))), s, `week ${s.week}, at the desk`);
        if (s.offer) S.answerSponsor(s, opts.sponsors ?? true);
        const m = S.enter(s, opts.grade ?? Math.floor(r() * 3));
        seen.meetings.push(m);
        while (!S.meetingOver(s)) {
            const { rivals } = S.stillIn(s);
            const order = [...rivals.map((id) => ({ id, n: r() })), { id: S.YOU, n: r() * 0.7 + skill * 0.6 }].sort((a, b) => b.n - a.n).map((x) => x.id);
            const rank = order.indexOf(S.YOU) + 1;
            const facts: Seen = { event: m.events[s.legs.length], rank, of: order.length, blank: false, close: r() < 0.3, record: false, best: r() < 0.3, showtimes: r() < skill ? 1 : 0, peak: 2 + r() * 3, showboat: r() < 0.15, bloopers: r() < 0.3 * (1 - skill) ? 1 : 0, wet: false };
            S.bank(s, order, facts);
            assert.deepEqual(S.readSeason(JSON.parse(JSON.stringify(s))), s, `week ${s.week}, between events`);
        }
        S.closeMeeting(s);
        assert.ok(HEADLINES[s.headline]);
        if (s.question) S.say(s, opts.tone ?? (["kind", "cheeky", "plain"] as const)[Math.floor(r() * 3)]);
        const post = S.openPost(s);
        seen.posts.push(post);
        assert.deepEqual(S.readSeason(JSON.parse(JSON.stringify(s))), s, `week ${s.week}, at the door`);
        assert.equal(s.time, S.EVENINGS);
        for (const id of post.filter((x) => S.chapter(s, x) === 3)) S.reply(s, id, "open");
        // answers one letter, and spends the other evening with the coach or at the fête
        const letter = s.post[0];
        S.reply(s, letter, S.chapter(s, letter) === 1 ? (opts.yes === false ? "no" : "yes") : r() < skill ? "won" : "lost");
        S.reply(s, s.post.find((x) => x === "coach" || x === "fete")!, "done");
        assert.equal(s.time, 0);
        S.nextWeek(s, who);
    }
    return { s, ...seen };
}

test("a season is ten weeks, and gets to the Games whoever plays it", () => {
    for (let seed = 1; seed <= 60; seed++) {
        const { s } = play(seed * 977, seed % 3 === 0 ? 0 : seed % 3 === 1 ? 0.5 : 1);
        assert.equal(s.week, S.WEEKS);
        assert.equal(s.weeks.length, S.WEEKS - 1);
        const field = S.gamesField(s, who.nation);
        assert.equal(new Set(field).size, 7);
        assert.ok(!field.includes(S.YOU));
        assert.ok(["both", "champion", "darling", "neither"].includes(S.finish(s, (seed % 8) + 1)));
        assert.deepEqual(S.readSeason(JSON.parse(JSON.stringify(s))), s);
    }
});

test("the week's meetings differ, and what they ask for goes together", () => {
    const twists = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
        const s = S.newSeason(1, seed * 7717, who);
        for (; s.week < S.WEEKS; S.nextWeek(s, who)) {
            assert.equal(s.offers.length, 3);
            assert.equal(new Set(s.offers.map((m) => m.twist)).size, 3, "three different twists");
            for (const m of s.offers) {
                twists.add(m.twist);
                assert.equal(new Set(m.events).size, m.events.length);
                assert.equal(new Set(m.field).size, 7);
                assert.equal(m.events.length, S.SIZE[m.grade]);
                assert.ok(TWISTS[m.twist] && ((TWISTS[m.twist] as { fits?: (e: readonly string[]) => boolean }).fits?.(m.events) ?? true));
                assert.ok(m.wet.every((id) => EVENT_INFOS[id].venue === "stadium" && m.events.includes(id)));
            }
            // no two meetings of a week are alike, and between them there is nearly everything
            const all = s.offers.flatMap((m) => m.events);
            assert.ok(new Set(all).size >= Math.min(all.length, EVENT_ORDER.length) - 2, all.join());
            S.enter(s, 0);
            for (const e of s.meeting!.events) s.run[e] = (s.run[e] ?? 0) + 1;
        }
    }
    assert.deepEqual([...twists].sort(), [...TWIST_IDS].sort(), "every twist turns up");
});

test("whatever you are like, a season lets you run nearly everything", () => {
    for (let seed = 1; seed <= 40; seed++) {
        const { s } = play(seed * 31337, 0.5, { grade: 1 });
        assert.ok(Object.keys(s.run).length >= EVENT_ORDER.length - 1, `${Object.keys(s.run).length} events`);
    }
});

test("a good season wins the table, a poor one is still asked to the Games", () => {
    const tally = (skill: number) => {
        const got = { table: 0, viewers: 0, late: 0, rank: 0 };
        for (let i = 1; i <= 80; i++) {
            const { s } = play(i * 6007, skill);
            got[S.invitation(s)]++;
            got.rank += S.rankOf(s) / 80;
        }
        return got;
    };
    const weak = tally(0), average = tally(0.5), strong = tally(1);
    assert.ok(strong.rank < average.rank && average.rank < weak.rank, JSON.stringify({ weak, average, strong }));
    assert.ok(strong.table === 80, JSON.stringify(strong));
    assert.ok(average.table > 50, JSON.stringify(average));
    assert.ok(weak.late + weak.viewers > 20, JSON.stringify(weak));
});

test("a knockout sends two home each time, and it can be you", () => {
    const s = S.newSeason(1, 5, who);
    const m = S.enter(s, 1);
    m.twist = "knockout";
    const facts: Seen = { event: m.events[0], rank: 8, of: 8, blank: false, close: false, record: false, best: false, showtimes: 0, peak: 1, showboat: false, bloopers: 0, wet: false };
    S.bank(s, [...m.field.slice(0, 5), S.YOU, ...m.field.slice(5)], facts);
    assert.deepEqual(S.stillIn(s), { you: true, rivals: m.field.slice(0, 5) });
    S.bank(s, [...m.field.slice(0, 5), S.YOU], { ...facts, event: m.events[1] });
    assert.deepEqual(S.stillIn(s), { you: false, rivals: m.field.slice(0, 4) });
    assert.ok(S.meetingOver(s));
    assert.equal(S.placeIn(s), 6);
    S.closeMeeting(s);
    assert.equal(HEADLINES[s.headline].head, "Early bath");
});

test("in pairs, two of you share a place", () => {
    const s = S.newSeason(1, 5, who);
    const m = S.enter(s, 0);
    m.twist = "pairs";
    const facts: Seen = { event: m.events[0], rank: 1, of: 8, blank: false, close: false, record: false, best: false, showtimes: 0, peak: 1, showboat: false, bloopers: 0, wet: false };
    S.bank(s, [S.YOU, ...m.field.slice(1), m.field[0]], facts);
    const table = S.standing(s);
    assert.equal(table.find((l) => l.id === S.YOU)!.with, m.field[0]);
    assert.equal(table.find((l) => l.id === S.YOU)!.points, 9);
    assert.equal(table.find((l) => l.id === m.field[0])!.points, 9);
    assert.ok(S.placeIn(s) >= 1 && S.placeIn(s) <= 4);
    assert.equal(table.reduce((n, l) => n + l.points, 0), 72, "each pair is counted once for each of the two");
});

test("sponsors give and take, and go away again", () => {
    for (const id of SPONSOR_IDS) {
        const s = S.newSeason(1, 11, who);
        s.offer = id;
        S.answerSponsor(s, true);
        assert.equal(s.sponsor?.id, id);
        for (let w = 0; w < SPONSORS[id].weeks; w++) {
            assert.ok(s.sponsor);
            const m = S.enter(s, 0);
            const { time, rain } = S.outlook(s, m, 0);
            if ("rain" in SPONSORS[id]) assert.equal(rain, EVENT_INFOS[m.events[0]].venue === "stadium");
            if ("night" in SPONSORS[id]) assert.equal(time, "night");
            for (const e of m.events) S.bank(s, [S.YOU, ...m.field], { event: e, rank: 1, of: 8, blank: false, close: false, record: false, best: true, showtimes: 1, peak: 5, showboat: false, bloopers: 1, wet: false });
            S.closeMeeting(s);
            S.nextWeek(s, who);
        }
        assert.equal(s.sponsor, null, id);
        assert.ok(s.offer !== id, "they do not ring twice");
    }
});

test("house rules add up", () => {
    assert.deepEqual(together({}, {}), {});
    assert.deepEqual(together({ pace: 1.1 }, { pace: 1.06, attempts: 1 }), { pace: 1.1 * 1.06, attempts: 1 });
    assert.deepEqual(together({ form: { a: 0.1 }, fade: 2 }, { form: { a: 0.1, "*": -0.1 } }), { form: { a: 0.2, "*": -0.1 }, fade: 2 });
});

test("every rival writes three letters, and what they think of you decides which", () => {
    assert.deepEqual(Object.keys(ARCS).sort(), RIVALS.map((r) => r.id).sort());
    const friend = play(3, 0.5, { tone: "kind", yes: true });
    const foe = play(3, 0.5, { tone: "cheeky", yes: false });
    const sum = (s: S.SeasonSave) => Object.values(s.regard).reduce((n, x) => n + x, 0);
    assert.ok(sum(friend.s) > sum(foe.s));
    assert.equal(regardName(-3), "Not speaking");
    assert.equal(regardName(3), "Would hold your towel");
    // answering one letter a week, somebody gets as far as the parcel
    let parcels = 0;
    for (let i = 1; i <= 40; i++) parcels += play(i * 41, 0.5).s.parcels.length;
    assert.ok(parcels / 40 >= 2 && parcels / 40 <= 5, `${parcels / 40} parcels a season`);
});

test("the rival from your own country writes as often as anybody", () => {
    const wrote: Record<string, number> = {};
    for (let seed = 1; seed <= 200; seed++) {
        const s = S.newSeason(1, seed * 7919, { nation: "JPN" });
        for (let w = 0; w < 9; w++) {
            S.enter(s, w % 3);
            while (!S.meetingOver(s)) S.bank(s, [S.YOU, ...S.stillIn(s).rivals], { event: s.meeting!.events[s.legs.length], rank: 1, of: 8, blank: false, close: false, record: false, best: false, showtimes: 0, peak: 3, showboat: false, bloopers: 0, wet: false });
            S.closeMeeting(s);
            for (const id of S.openPost(s, "JPN")) wrote[id] = (wrote[id] ?? 0) + 1;
            S.reply(s, s.post[0], S.chapter(s, s.post[0]) === 3 ? "open" : "yes");
            S.nextWeek(s, { nation: "JPN" });
        }
    }
    const rest = RIVALS.filter((x) => x.id !== "arata").map((x) => wrote[x.id]);
    assert.ok(wrote.arata > Math.min(...rest) * 0.9 && wrote.arata < Math.max(...rest) * 1.5, `arata ${wrote.arata}, the rest ${Math.min(...rest)} to ${Math.max(...rest)}`);
});
test("there are enough words for a season", () => {
    assert.equal(OPENINGS.length, S.WEEKS);
    for (const g of S.GRADES) assert.ok(MEETINGS[g].length >= 9);
    assert.ok(QUESTIONS.some((q) => q.if === "beat") && QUESTIONS.some((q) => q.if === "beaten"));
    assert.deepEqual(SLOTS.map((s) => s.level), ["easy", "normal", "hard", "legend"]);
});

test("a season that does not add up is not read", () => {
    const good = S.newSeason(1, 77, who);
    const with_ = (change: (s: any) => void) => {
        const s = JSON.parse(JSON.stringify(good));
        change(s);
        return S.readSeason(s);
    };
    assert.ok(with_(() => {}));
    for (const bad of [null, 3, "x", {}, []]) assert.equal(S.readSeason(bad), null);
    assert.equal(with_((s) => (s.week = 40)), null);
    assert.equal(with_((s) => (s.offers[0].events = ["chess"])), null);
    assert.equal(with_((s) => (s.offers[1].twist = "toString")), null);
    assert.equal(with_((s) => (s.step = "meeting")), null);
    assert.equal(with_((s) => (s.table.you = "lots")), null);
    assert.equal(with_((s) => delete s.regard.vance), null);
    assert.equal(with_((s) => (s.sponsor = { id: "nobody", weeks: 2 })), null);
});
