import assert from "node:assert/strict";
import { test } from "node:test";
import { panes } from "../src/core/split";
import { percentile, pickPreset, summary, type Fixed } from "../src/game/measure";

test("a scene's frames come down to the numbers that matter", () => {
    const s = summary([...Array(98).fill(10), 60, 100]);
    assert.equal(s.frames, 100);
    assert.equal(s.median, 10);
    assert.equal(s.p95, 10);
    assert.equal(s.p99, 60);
    assert.equal(s.longest, 100);
    assert.equal(s.over50, 2);
    assert.equal(s.low1, 10); // the worst one in a hundred took 100 ms
    assert.equal(s.fps, 87.7);
    assert.equal(summary([]).fps, 0);
    assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
});

test("the first launch starts at High and goes where the machine says", async () => {
    /** a machine that needs `high` ms for High, and the others in proportion */
    const on = async (high: number, deck = false) => {
        const cost: Record<Fixed, number> = { low: high * 0.35, medium: high * 0.65, deck: high * 0.8, high, ultra: high * 1.5 };
        const tried: Fixed[] = [];
        const got = await pickPreset(async (p) => (tried.push(p), cost[p]), deck);
        return `${got} after ${tried.join(", ")}`;
    };
    assert.equal(await on(3), "ultra after high, ultra");
    assert.equal(await on(8), "high after high");
    assert.equal(await on(15), "medium after high, medium");
    assert.equal(await on(40), "low after high, medium");
    // a Steam Deck has a preset of its own, and is not given more even if it could
    assert.equal(await on(3, true), "deck after deck");
    assert.equal(await on(12, true), "deck after deck");
    assert.equal(await on(15, true), "medium after deck, medium");
    assert.equal(await on(40, true), "low after deck, medium");
});

test("a split screen is covered once, whatever the number of players", () => {
    for (const n of [0, 1, 2, 3, 4]) {
        const p = panes(n);
        assert.equal(p.length, Math.max(1, n));
        const area = p.reduce((a, q) => a + q.w * q.h, 0);
        assert.equal(area, n === 3 ? 0.75 : 1);
        for (const q of p) assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1 && q.y + q.h <= 1);
    }
    // the first player is top left, as everyone expects
    assert.deepEqual(panes(4)[0], { x: 0, y: 0.5, w: 0.5, h: 0.5 });
});
