import assert from "node:assert/strict";
import { test } from "node:test";
import { MARKS, Tracer, markOf, nextUp, packGhost, shareAt, timeAt, unpackGhost, type Ghost } from "../src/game/ghosts";

const look = { hairStyle: "afro", height: 1.04, build: 0.72 } as const;

/** A race run at a changing speed, in uneven frames, as it would be. */
function race(length = 100, base = 9): { at: number[]; time: number } {
    const tr = new Tracer(length);
    let d = 0;
    let t = 0;
    for (let i = 0; d < length; i++) {
        const dt = i % 7 === 3 ? 1 / 24 : 1 / 120;
        const v = t < 0.15 ? 0 : (base + 1.5 * Math.sin(t)) * (1 - Math.exp(-(t - 0.15) / 1.1));
        if (d + v * dt >= length) {
            const time = t + (length - d) / v;
            tr.pass(length, time);
            return { at: tr.finish(time)!, time };
        }
        d += v * dt;
        t += dt;
        tr.pass(d, t);
    }
    throw new Error("never got there");
}

test("a race is kept as it was run, whatever the frame rate", () => {
    const { at, time } = race();
    assert.equal(at.length, MARKS);
    assert.equal(at[MARKS - 1], time);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] > at[i - 1]);
    // there and back again: where it was at a time is when it was at that place
    for (let s = 0.02; s < 1; s += 0.013) assert.ok(Math.abs(shareAt(at, timeAt(at, s)) - s) < 1e-6, String(s));
    assert.equal(shareAt(at, -1), 0);
    assert.equal(shareAt(at, 99), 1);
});

test("a race fits beside a mark on a leaderboard and comes back the same", () => {
    const { at, time } = race();
    const packed = packGhost(at, look);
    assert.ok(packed.length + 2 <= 64, `${packed.length} numbers`);
    assert.ok(packed.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 31));
    const g = unpackGhost("sprint", packed, Math.round(time * 1000) / 1000, "Pip")!;
    assert.deepEqual(g.shape, { hair: "afro", height: 1.04, build: 0.72 });
    g.at.forEach((t, i) => assert.ok(Math.abs(t - at[i]) < 0.0011));
    assert.equal(markOf(g), Math.round(time * 1000) / 1000);
});

test("a race that does not add up is nobody's", () => {
    const { at, time } = race();
    const ok = packGhost(at, look);
    assert.ok(unpackGhost("sprint", ok, time, null));
    assert.equal(unpackGhost("sprint", ok, time - 0.5, null), null, "not the time on the board");
    assert.equal(unpackGhost("javelin", ok, time, null), null, "not a race");
    assert.equal(unpackGhost("sprint", [], time, null), null);
    assert.equal(unpackGhost("sprint", [1, 0, 3], time, null), null);
    // half of it in no time at all, and the rest at a walk
    const jump = at.map((t, i) => (i < 20 ? i * 0.01 : t));
    assert.equal(unpackGhost("sprint", packGhost(jump, look), time, null), null);
});

test("a course that was not covered is not a race", () => {
    const tr = new Tracer(100);
    tr.pass(40, 5);
    assert.equal(tr.finish(9.9), null);
    tr.reset();
    assert.equal(tr.finish(9.9), null);
});

test("the next friend up is the one just ahead", () => {
    const g = (name: string, mark: number): Ghost => ({ event: "sprint", name, at: [mark], shape: { hair: "crop", height: 1, build: 0.5 } });
    const all = [g("a", 9.6), g("b", 10.4), g("c", 9.9), g("d", 11)];
    const low = { better: "low" } as const;
    assert.equal(nextUp(all, low, 10.2)!.name, "c");
    assert.equal(nextUp(all, low, 9.5)!.name, "a", "nobody ahead: the best of the rest");
    assert.equal(nextUp(all, low, undefined)!.name, "d", "no mark yet: somebody catchable");
    assert.equal(nextUp([], low, 10), null);
});
