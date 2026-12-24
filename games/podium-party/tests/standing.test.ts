import assert from "node:assert/strict";
import { test } from "node:test";
import { standingOf, worthShowing } from "../src/events/standing";

test("a leader who throws worse is not told they have taken the lead", () => {
    assert.equal(standingOf(82, { mine: 86, others: 80 }), "stays");
    assert.equal(standingOf(87, { mine: 86, others: 80 }), "extends");
});

test("the lead is taken from behind, level or nothing", () => {
    assert.equal(standingOf(81, { mine: 70, others: 80 }), "leads");
    assert.equal(standingOf(81, { mine: NaN, others: NaN }), "leads");
    assert.equal(standingOf(81, { mine: 80, others: 80 }), "leads");
});

test("short of the lead, it is an improvement or it is not", () => {
    assert.equal(standingOf(75, { mine: 70, others: 80 }), "improves");
    assert.equal(standingOf(75, { mine: NaN, others: 80 }), "improves");
    assert.equal(standingOf(75, { mine: 78, others: 80 }), "behind");
    assert.equal(standingOf(80, { mine: 78, others: 80 }), "improves", "level with the leader is not the lead");
});

test("a record already beaten today has to be beaten again", () => {
    assert.equal(standingOf(105, { mine: NaN, others: 80, record: 104.8 }), "record");
    assert.equal(standingOf(105, { mine: NaN, others: 106, record: 104.8 }), "improves");
    assert.equal(standingOf(105, { mine: 106, others: 80, record: 104.8 }), "stays");
    assert.equal(standingOf(107, { mine: 106, others: 80, record: 104.8 }), "record");
});

test("of several leads nobody saw, only the last is announced", () => {
    const list = [
        { id: 1, why: "lead", rival: true },
        { id: 2, why: "bust", rival: true },
        { id: 3, why: "lead", rival: false },
    ] as const;
    assert.deepEqual(worthShowing(list).map((x) => x.id), [2, 3]);
});
