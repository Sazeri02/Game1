import assert from "node:assert/strict";
import { test } from "node:test";
import { AWAY, BOX_AFTER, GO, REACH, STICK, SWAP, WAIT, away, closeUp, easeTo, goBand, goGrade, inReach, swapGrade } from "../src/events/exchange";
import { lapAt } from "../src/world/layout";
import { EVENT_INFOS, rankRows, type Competitor } from "../src/game/types";
import { medallists, teamName } from "../src/game/team";
import { eveningLines } from "../src/game/evening";

const DT = 1 / 120;

/** One exchange with the next runner setting off at `gap` metres: how much box was left, and how fast it moved. */
function exchange(gap: number, chase = 11): { left: number; v: number; seconds: number } | null {
    let inn = 100 - WAIT - gap;
    let out = 100 - WAIT;
    let v = 0;
    let t = 0;
    const end = 100 + BOX_AFTER;
    for (; t < 12; t += DT) {
        inn += chase * DT;
        v = away(v, DT, easeTo(out - inn, Math.max(0.5, end - 1.2 - out), chase));
        out += v * DT;
        const closing = chase - v;
        if (closing > 0.15 && inReach(out - inn, closing)) break;
    }
    if (t >= 12) return null;
    // on rails from the shout
    const from = out - inn;
    const closing = chase - v;
    for (let age = 0; age < STICK; age += DT) {
        v = away(v, DT, Math.max(4, ((end - 0.6 - out) / Math.max(0.1, STICK + 0.3 - age)) * 1.15));
        out += v * DT;
        inn = Math.max(inn, out - closeUp(from, closing, age));
        t += DT;
    }
    assert.ok(Math.abs(out - inn - REACH) < 0.25, `the hands meet on the beat (${(out - inn).toFixed(2)} m)`);
    return { left: end - out, v, seconds: t };
}

test("the go: the tape is where the bright band says it is", () => {
    assert.equal(goGrade((GO.from + GO.to) / 2), "perfect");
    assert.equal(goGrade(GO.from + 0.3), "early");
    assert.equal(goGrade(GO.to - 0.3), "late");
    assert.equal(goGrade(GO.wild + 0.3), "wild");
    assert.equal(goGrade(GO.slow - 0.3), "asleep");
    const { from, to } = goBand(1.6);
    assert.ok(from > GO.from && to < GO.to, "help widens it");
    assert.ok(goBand(20).from < GO.wild && goBand(20).to > GO.slow, "but never as far as wrong");
});

test("a runner who goes on the tape gets the baton inside the box, at speed", () => {
    for (const chase of [9.5, 10.5, 11, 11.8]) {
        const good = exchange((GO.from + GO.to) / 2, chase)!;
        assert.ok(good && good.left > 0, `chased at ${chase} m/s: ${good?.left.toFixed(1)} m of box to spare`);
        assert.ok(good.v > 7.5, `and moving at ${good.v.toFixed(1)} m/s`);
        const slow = exchange(GO.slow, chase)!;
        assert.ok(slow.v < good.v - 0.8, `late is slower: ${slow.v.toFixed(1)} against ${good.v.toFixed(1)} m/s`);
    }
    assert.ok(AWAY.v < 11, "nobody outruns the baton for ever");
});

test("the hands: both of them have to be right", () => {
    assert.equal(swapGrade([0.02, -0.03]).grade, "perfect");
    assert.equal(swapGrade([0.02, 0.12]).grade, "good");
    assert.equal(swapGrade([0, -0.2]).grade, "juggle");
    assert.equal(swapGrade([0, Infinity]).grade, "drop");
    assert.equal(swapGrade([0.09], 1.5).grade, "perfect", "a wider window for whoever is having one");
    assert.ok(Math.abs(swapGrade([0.05, -0.05]).apart - 0.1) < 1e-9, "and what they will argue about is the difference");
    assert.ok(SWAP.perfect < SWAP.good && SWAP.good < SWAP.juggle && SWAP.juggle < SWAP.last);
});

test("every lane is four hundred metres round, and ends at the line", () => {
    for (const lane of [3, 4, 5, 6]) {
        let d = 0;
        for (let s = 0; s < 400; s += 0.5) {
            const a = lapAt(lane, s);
            const b = lapAt(lane, s + 0.5);
            d += Math.hypot(b.x - a.x, b.z - a.z);
            assert.ok((b.x - a.x) * a.tx + (b.z - a.z) * a.tz > 0, `lane ${lane}, ${s} m: it points the way it goes`);
        }
        assert.ok(Math.abs(d - 400) < 0.2, `lane ${lane}: ${d.toFixed(2)} m`);
    }
    assert.ok(Math.abs(lapAt(3, 400).x - lapAt(6, 400).x) < 1e-6, "one finish line");
    assert.ok(Math.abs(lapAt(3, 0).x - lapAt(6, 0).x) + Math.abs(lapAt(3, 0).z - lapAt(6, 0).z) > 5, "and a stagger at the start");
});

const who = (id: string, seat?: number) => ({ id, name: seat ? `Player ${["", "One", "Two", "Three", "Four"][seat]}` : `Ann ${id}`, isPlayer: !!seat, playerIndex: seat, nation: { code: "GBR" } }) as unknown as Competitor;

test("a team takes one place between them", () => {
    const rows = rankRows(EVENT_INFOS.relay, [
        { competitor: who("a"), value: 38.2, team: 0 },
        { competitor: who("p1", 1), value: 37.9, team: 1 },
        { competitor: who("b"), value: 38.2, team: 0 },
        { competitor: who("p2", 2), value: 37.9, team: 1 },
        { competitor: who("c"), value: 39.1, team: 2 },
        { competitor: who("d"), value: 39.1, team: 2 },
    ]);
    assert.deepEqual(rows.map((r) => r.rank), [1, 1, 2, 2, 3, 3]);
    const steps = medallists(rows);
    assert.deepEqual(steps.map((s) => s.map((c) => c.id)), [["p1", "p2"], ["a", "b"], ["c", "d"]]);
    assert.equal(teamName(steps[0]), "Player One & Player Two");
    assert.equal(teamName([1, 2, 3, 4].map((n) => who(`p${n}`, n))), "The Sofa");
    // on the same side, nobody beats anybody
    assert.deepEqual(eveningLines(rows, [0, 1, 0]).map((l) => [l.beaten, l.medal, l.calls]), [[1, 3, 2], [1, 3, 0]]);
});

test("everybody else still gets a step each", () => {
    const rows = rankRows(EVENT_INFOS.sprint, [9.9, 10.1, 10.0, 10.4].map((value, i) => ({ competitor: who(String(i)), value })));
    assert.deepEqual(medallists(rows).map((s) => s.map((c) => c.id)), [["0"], ["2"], ["1"]]);
});
