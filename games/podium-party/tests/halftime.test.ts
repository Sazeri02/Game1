import assert from "node:assert/strict";
import { test } from "node:test";
import { heave, HOP, Hopper, LEAN, pull, raceLines, TUG, tugCalls, tugLines, tugSides, Wobble } from "../src/events/halftime/rules";

const DT = 1 / 120;
/** The same numbers every time. */
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Runs a mascot for a while, stepping whenever `when` says so. Returns metres covered and falls. */
function dash(seconds: number, when: (w: Wobble, t: number) => -1 | 1 | 0): { metres: number; falls: number } {
    const w = new Wobble();
    let metres = 0, falls = 0;
    for (let t = 0; t < seconds; t += DT) {
        const side = when(w, t);
        if (side) w.step(side);
        w.update(DT);
        metres += w.pace * DT;
        if (w.gone) falls++, w.right(1);
    }
    return { metres, falls };
}

test("mascots: a patient step beats a nervous one, and nobody has to fall over", () => {
    const at = (lean: number) => dash(15, (w) => (Math.abs(w.lean) >= lean ? (Math.sign(w.lean) as -1 | 1) : 0));
    const [nervous, patient, bold] = [at(0.2), at(LEAN.good + 0.02), at(LEAN.great + 0.02)];
    assert.ok(patient.metres > nervous.metres * 1.25 && bold.metres > patient.metres, `${nervous.metres} ${patient.metres} ${bold.metres}`);
    assert.deepEqual([nervous.falls, patient.falls, bold.falls], [0, 0, 0]);
});

test("mascots: left, right, left, right as fast as you like gets you nowhere", () => {
    let foot: -1 | 1 = 1;
    const mash = dash(15, (_, t) => (Math.floor(t * 12) !== Math.floor((t - DT) * 12) ? (foot = -foot as -1 | 1) : 0));
    const good = dash(15, (w) => (Math.abs(w.lean) >= LEAN.good ? (Math.sign(w.lean) as -1 | 1) : 0));
    assert.ok(mash.metres < good.metres * 0.7, `${mash.metres} against ${good.metres}`);
});

test("mascots: doing nothing at all ends on the grass", () => {
    assert.ok(dash(4, () => 0).falls > 0);
});

/** Metres covered in a sack, pressing `off` seconds after each landing (null: never). */
function sacks(seconds: number, off: number | null, lag = 0, wide = 1): number {
    const h = new Hopper();
    let metres = 0;
    for (let t = 0; t < seconds; t += DT) {
        if (off !== null && h.due <= -off + 1e-9) h.press(lag, wide);
        const length = h.length;
        const call = h.update(DT, lag, wide);
        if (call === "tangle") h.floor();
        else if (call) metres += length;
    }
    // (and whatever of a hop is left when time is called)
    return metres + h.length * h.along;
}

test("sacks: on the landing beats nearly on the landing, which beats early, and doing nothing still shuffles", () => {
    const [great, good, early, never] = [sacks(12, 0), sacks(12, -0.09), sacks(12, -0.2), sacks(12, null)];
    assert.ok(great > good * 1.03 && good > early && early > 0 && never > 0, `${great} ${good} ${early} ${never}`);
    assert.ok(great > never * 2);
});

test("sacks: hammering the button is a tangle every time", () => {
    const h = new Hopper();
    h.spring = 3;
    h.air = 0.6;
    for (let t = 0; t < 0.1; t += DT) h.update(DT);
    assert.equal(h.press(), "tangle");
    assert.equal(h.press(), "none", "and only the first of a hop counts");
});

test("sacks: a late picture is allowed for, and kinder timing is kinder", () => {
    const h = new Hopper();
    for (let t = 0; t < h.air - 1e-9; t += DT) h.update(DT);
    const due = h.due;
    assert.equal(h.press(), "great");
    const slow = new Hopper();
    slow.t = slow.air + 0.09 + due;
    assert.equal(slow.press(0.09), "great", "seen 90 ms late, pressed 90 ms late");
    const [strict, kind] = [new Hopper(), new Hopper()];
    strict.t = kind.t = strict.air - 0.16;
    assert.deepEqual([strict.press(), kind.press(0, 1.5)], ["early", "good"]);
});

test("the caller: about twenty heaves, getting quicker, with at least one trap and never two together", () => {
    for (let seed = 1; seed < 400; seed++) {
        const calls = tugCalls(seeded(seed));
        const waits = calls.filter((c) => c.kind === "wait").length;
        assert.ok(waits >= 1 && waits <= 7, `${waits} waits`);
        assert.equal(calls[calls.length - 1].kind, "heave");
        assert.ok(calls.every((c, i) => c.kind === "heave" || (i > 2 && calls[i - 1].kind === "heave")));
        const gaps = calls.slice(1, -1).map((c, i) => c.at - calls[i].at);
        assert.ok(gaps[0] > gaps[gaps.length - 1] && Math.min(...gaps) > TUG.quick - 0.01);
        assert.ok(calls[calls.length - 1].at < 22, "a round is about half a minute");
    }
});

test("the rope: one good puller with a friend beats two who will not listen", () => {
    assert.deepEqual([pull(0), pull(0.1), pull(-0.1), pull(0.3), pull(0.2, 1.5)], [1, 0.7, 0.7, 0.25, 0.7]);
    assert.ok(heave([1, 1]) > heave([1]) && heave([1, 0.25]) < heave([0.7, 0.7]));
    assert.equal(heave([]), 0);
});

test("sides: everybody is on one, evenly, and four friends swap partners from show to show", () => {
    for (const n of [2, 3, 4]) {
        const seats = [1, 2, 3, 4].slice(0, n) as (1 | 2 | 3 | 4)[];
        for (let show = 0; show < 6; show++) {
            const [a, b] = tugSides(seats, show);
            assert.deepEqual([...a, ...b].sort(), seats);
            assert.ok(Math.abs(a.length - b.length) <= 1);
        }
    }
    const partners = [0, 1, 2].map((show) => tugSides([1, 2, 3, 4], show)[0][1]);
    assert.equal(new Set(partners).size, 3);
});

test("points: one for each friend beaten and one for winning outright, and two for staying dry", () => {
    assert.deepEqual(raceLines([3, 1, null, 2]).map((l) => [l.seat, l.said, l.points]), [[3, "1st", 3], [1, "2nd", 1], [2, "4th", 0]]);
    assert.deepEqual(raceLines([null, 2, 1, null]).map((l) => l.points), [1, 0], "a rival won it");
    assert.deepEqual(tugLines([4, 1], [2, 3]).map((l) => l.points), [2, 0, 0, 2]);
    assert.ok(HOP.great < HOP.early && HOP.early < HOP.tangle);
});
