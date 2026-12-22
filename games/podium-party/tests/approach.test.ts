// The high jumper's run: nine claps that get quicker, and what it is worth to be on them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Approach, CLAPS, JUMP, RHYTHM, RUN, STRIDES, metresAt } from "../src/events/approach";

const DT = 1 / 120;

/** Runs it with taps so far off the claps (s), for ever if asked at a fixed rate instead. Stops at the ninth clap. */
function run(opts: { off?: (beat: number) => number; claps?: number; mash?: number; window?: number; lag?: number } = {}): Approach {
    const a = new Approach();
    a.claps = opts.claps ?? 0;
    a.window = opts.window ?? 1;
    a.lag = opts.lag ?? 0;
    a.begin("left");
    let next = 1;
    let t = 0;
    let mashed = 0;
    let side: "left" | "right" = "right";
    while (a.jumpError() < 0) {
        t += DT;
        let tap = false;
        if (opts.mash) {
            if (t >= mashed) {
                mashed += 1 / opts.mash;
                tap = true;
            }
        } else if (next < JUMP && -a.timeTo(next) - a.lag >= (opts.off?.(next) ?? 0)) {
            next++;
            tap = true;
        }
        a.update(DT, { left: tap && side === "left", right: tap && side === "right" });
        if (tap) side = side === "left" ? "right" : "left";
    }
    return a;
}

test("the claps get quicker and the run keeps to them", () => {
    for (let i = 1; i < RHYTHM.length; i++) assert.ok(RHYTHM[i] < RHYTHM[i - 1]);
    const all = RHYTHM.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(metresAt(all) - RUN) < 1e-9);
    assert.equal(metresAt(0), 0);
    let was = 0;
    let at = 0;
    for (let i = 0; i < JUMP; i++) {
        at += RHYTHM[i];
        assert.ok(Math.abs(metresAt(at) - metresAt(at - RHYTHM[i]) - STRIDES[i]) < 1e-9);
    }
    // never backwards, and never faster than a person
    for (let t = 0; t < all; t += 0.01) {
        const m = metresAt(t);
        assert.ok(m >= was && (m - was) / 0.01 < 9, `at ${t.toFixed(2)}`);
        was = m;
    }
});

test("feet on the claps are worth nearly all there is, and a mash is worth hardly any", () => {
    const good = run();
    assert.ok(good.form > 0.95 && good.perfects === JUMP - 1, String(good.form));
    for (const rate of [6, 8, 10, 14]) {
        const mash = run({ mash: rate });
        assert.ok(mash.form < 0.55, `${rate} Hz: ${mash.form}`);
    }
    assert.ok(run({ off: () => 0.045 }).form < good.form);
    assert.ok(run({ off: (n) => (n % 2 ? 0.12 : -0.12) }).form < 0.7);
});

test("a quicker clap is over sooner, and pays in height", () => {
    const secs = (claps: number) => {
        const a = new Approach();
        a.claps = claps;
        a.begin("left");
        a.form = 1;
        let t = 0;
        while (a.jumpError() < 0) (a.update(DT, { left: false, right: false }), (a.form = 1), (t += DT));
        return t;
    };
    assert.ok(secs(1) < secs(0) - 0.2 && secs(2) < secs(1) - 0.2);
    assert.ok(CLAPS.worth > 0.02);
    assert.ok(run({ claps: 2 }).form > 0.95, "somebody on every clap keeps up with the quickest");
});

test("a late picture costs nothing once the game knows about it", () => {
    assert.ok(Math.abs(run({ lag: 0.08 }).form - run().form) < 0.02);
});

test("a kinder window is kinder", () => {
    const wobble = (n: number) => (n % 2 ? 0.11 : -0.11);
    assert.ok(run({ off: wobble, window: 1.5 }).form > run({ off: wobble }).form + 0.1);
});
