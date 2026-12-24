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

test("the last event of a party night counts double, and says so", () => {
    const e = new Evening(2);
    e.add({ eventId: "sprint", rows: [row(1, 1), row(2, 2)] } as any);
    const last = e.add({ eventId: "relay", rows: [row(2, 1), row(1, 2)] } as any, true);
    assert.deepEqual(last.lines.map((l) => [l.points, l.double]), [[4, true], [12, true]]);
    assert.deepEqual([e.total(1), e.total(2)], [10, 14]);
});

test("everybody goes home with something, no two of them the same unless there is nothing left to give", () => {
    const e = new Evening(4);
    e.add({ eventId: "sprint", rows: [row(1, 1), row(2, 2), row(3, 3), row(4, 8)], calls: [0, 0, 0, 0, 2] } as any);
    e.addShow({ rounds: [{ id: "sackRace", name: "Sack Race", lines: [{ seat: 3, said: "1st", points: 4 }] }] });
    e.add({ eventId: "swim", rows: [row(2, 1), row(1, 2), row(3, 4), row(4, 8)] } as any);
    const cards = e.honours();
    assert.equal(cards.size, 4);
    assert.equal(cards.get(4), "Best eye on the sofa");
    assert.equal(cards.get(3), "Star of the Half-time Show");
    assert.equal(new Set(cards.values()).size, 4);
    // a night that never started still has a table
    assert.deepEqual([...new Evening(2).honours().values()], ["Best company", "Best company"]);
});
