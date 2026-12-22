import assert from "node:assert/strict";
import { test } from "node:test";
import { Evening, eveningLines } from "../src/game/evening";

const row = (seat: number | 0, rank: number, value = 10) => ({ competitor: { isPlayer: seat > 0, playerIndex: seat || undefined }, rank, value, display: "" }) as any;

test("three points for each friend left behind, and a medal against the field on top", () => {
    const lines = eveningLines([row(2, 1), row(0, 2), row(1, 3), row(3, 7), row(4, 8)]);
    assert.deepEqual(lines.map((l) => [l.seat, l.beaten, l.medal, l.points]), [[1, 6, 1, 7], [2, 9, 3, 12], [3, 3, 0, 3], [4, 0, 0, 0]]);
});

test("a dead heat is a point each, and nobody beats anybody without a mark", () => {
    const lines = eveningLines([row(1, 4), row(2, 4), row(3, 8, -Infinity)]);
    assert.deepEqual(lines.map((l) => l.points), [4, 4, 0]);
});

test("the best eye on the sofa gets two, shared if it is shared, and never for no right calls", () => {
    const rows = [row(1, 5), row(2, 6)];
    assert.deepEqual(eveningLines(rows, [0, 2, 2]).map((l) => l.calls), [2, 2]);
    assert.deepEqual(eveningLines(rows, [0, 0, 1]).map((l) => l.calls), [0, 2]);
    assert.deepEqual(eveningLines(rows, [0, 0, 0]).map((l) => l.calls), [0, 0]);
});

test("the running score adds up, leaders first, and level scores share a place", () => {
    const e = new Evening(3);
    e.add({ eventId: "sprint", rows: [row(1, 4), row(2, 5), row(3, 6)] } as any);
    e.add({ eventId: "dive", rows: [row(2, 4), row(1, 5), row(3, 6)] } as any);
    assert.deepEqual(e.table(), [{ seat: 1, points: 9, place: 1 }, { seat: 2, points: 9, place: 1 }, { seat: 3, points: 0, place: 3 }]);
});
