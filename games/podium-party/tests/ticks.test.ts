import assert from "node:assert/strict";
import { test } from "node:test";
import { chance, deal } from "../src/core/chance";
import { Glide, TICK, Ticker } from "../src/core/ticks";
import { Vector3 } from "../src/engine/babylon";

const total = (dts: number[]): number => {
    const t = new Ticker();
    return dts.reduce((n, dt) => n + t.due(dt), 0);
};

test("ten seconds are ten seconds of ticks at any frame rate", () => {
    for (const fps of [24, 30, 45, 60, 72, 75, 90, 100, 120, 144, 165, 240]) {
        const n = total(Array.from({ length: fps * 10 }, () => 1 / fps));
        assert.ok(Math.abs(n - 1200) <= 1, `${fps}: ${n}`);
    }
});

test("a screen that keeps step, near enough, gets the same number of ticks every frame", () => {
    const t = new Ticker();
    t.owed = TICK * 0.999;
    const counts: number[] = [];
    // vsync, stamped a tenth of a millisecond out either way
    for (let i = 0; i < 400; i++) counts.push(t.due(1 / 60 + (i % 2 ? 1e-4 : -1e-4)));
    assert.deepEqual(new Set(counts.slice(12)), new Set([2]));
    assert.ok(t.owed < TICK * 0.01, "and what was left over has drained away");
});

test("uneven frames neither lose nor make time", () => {
    const t = new Ticker();
    let given = 0;
    let n = 0;
    for (let i = 0; i < 3000; i++) {
        const dt = 0.004 + 0.03 * Math.abs(Math.sin(i * 12.9898));
        given += dt;
        n += t.due(dt);
    }
    assert.ok(Math.abs(given - n * TICK - t.owed) < 1e-3);
});

test("what moves is carried on for the drawing and put back; what was cut to its place is not", () => {
    const runner = { position: new Vector3(1, 0, 0) };
    const placed = { position: new Vector3(0, 0, 0) };
    const g = new Glide();
    g.begin();
    g.mark(runner, 0.25);
    g.mark(placed, 0.25);
    g.end();
    runner.position.x = 1.1;
    placed.position.x = 40;
    g.lead(0.5);
    assert.ok(Math.abs(runner.position.x - 1.15) < 1e-9);
    assert.equal(placed.position.x, 40);
    g.back();
    assert.equal(runner.position.x, 1.1);
});

test("the same hand is the same luck", () => {
    deal(4242);
    const a = Array.from({ length: 50 }, chance);
    deal(4242);
    assert.deepEqual(Array.from({ length: 50 }, chance), a);
    deal(4243);
    assert.notDeepEqual(Array.from({ length: 50 }, chance), a);
    assert.ok(a.every((x) => x >= 0 && x < 1));
});
