import assert from "node:assert/strict";
import { test } from "node:test";
import { crossing, DIP_LEN, STROKE_EARLY, STROKE_LATE, STROKE_PERIOD, strokeGrade, turnGrade, turnWindow } from "../src/events/timing";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

test("the line is crossed at the same instant whatever the frame rate", () => {
    for (const fps of [30, 60, 120, 144]) {
        const dt = 1 / fps;
        let x = 0;
        let t = 0;
        let at = NaN;
        while (t < 20 && !(at === at)) {
            const c = crossing(100 - x, 10, dt);
            if (c) at = t + c.offset;
            x += 10 * dt;
            t += dt;
        }
        near(at, 10, 1e-6);
    }
});

test("nothing crosses in a frame that ends short of the line", () => {
    assert.equal(crossing(5, 10, 0.1), null);
    assert.equal(crossing(1, 0, 0.1), null);
    assert.equal(crossing(1, 10, 0), null);
});

test("a dip at its peak is worth 45 ms, a late one 8", () => {
    const gain = (age: number) => crossing(0.6, 10, 0.1, DIP_LEN - age + 0.06)?.gain ?? NaN;
    near(gain(0.25), 0.045);
    near(gain(0.1), 0.022);
    near(gain(0.03), 0.008);
    near(crossing(0.6, 10, 0.1)!.gain, 0);
});

test("a dip can't take back time that has already gone", () => {
    const c = crossing(0.05, 10, 0.1, DIP_LEN - 0.25)!;
    assert.ok(c.offset >= 0);
    near(c.offset + c.gain, 0.005);
});

test("strokes are graded by the time since the last one", () => {
    assert.equal(strokeGrade(STROKE_PERIOD, false, 1), 1.08);
    assert.equal(strokeGrade(STROKE_PERIOD * (1 + STROKE_LATE - 0.01), false, 1), 1.08);
    assert.equal(strokeGrade(STROKE_PERIOD * (1 + STROKE_LATE + 0.01), false, 1), 0.85);
    assert.equal(strokeGrade(STROKE_PERIOD * (1 - STROKE_EARLY - 0.01), false, 1), 0.7);
    assert.equal(strokeGrade(STROKE_PERIOD * 0.5, false, 1), 0.12);
    assert.equal(strokeGrade(STROKE_PERIOD, true, 1), 0.2, "the same arm twice");
});

test("hammer turns: perfect inside good, both wider with speed and with a kinder window", () => {
    for (const speed of [4, 8, 12, 16]) {
        const w = turnWindow(speed, 1);
        assert.ok(w.perfect < w.good && w.good < w.near);
        assert.ok(turnWindow(speed, 1.4).perfect > w.perfect);
    }
    assert.ok(turnWindow(16, 1).good > turnWindow(4, 1).good);
});

test("hammer taps report how early or late they were", () => {
    const g = (d: number) => turnGrade(10 + d, 10 + d, 10, 10, 1)!;
    assert.equal(g(0).grade, "perfect");
    assert.equal(g(0).ms, 0);
    assert.equal(g(0.1).ms, 10);
    assert.equal(g(-0.1).ms, -10);
    assert.equal(g(0.5).grade, "good");
    assert.equal(g(0.9).grade, "near", "a little off the beat still counts for something");
    assert.equal(g(1.3).grade, "miss");
    assert.equal(turnGrade(0, 0, 10, 10, 1), null, "too early to belong to this turn");
});
