import assert from "node:assert/strict";
import { test } from "node:test";
import { AWARDS, bankLeg, circuitPoints, circuitTotal, dailyCard, dailyEvents, targetMark, TIERS } from "../src/game/circuitRules";
import { EVENT_INFOS } from "../src/game/types";

test("a target is met on the printed mark, and doubling doubles it", () => {
    for (let day = 21_000; day < 21_020; day++) {
        for (const id of dailyEvents(day)) {
            const worse = EVENT_INFOS[id].better === "low" ? 1 : -1;
            for (const tier of TIERS) {
                const target = targetMark(id, tier);
                const score = (mark: number | null, boost = false) => circuitPoints(id, { tier, boost, mark });
                assert.equal(score(target), AWARDS[tier]);
                assert.equal(score(target - worse, true), 2 * AWARDS[tier]);
                assert.equal(score(target + worse, true), 0);
                assert.equal(score(null, true), 0);
                assert.equal(score(NaN), 0);
            }
        }
    }
});

test("harder tiers ask for more", () => {
    for (const info of Object.values(EVENT_INFOS)) {
        const [bronze, silver, gold] = TIERS.map((t) => targetMark(info.id, t));
        assert.ok(info.better === "low" ? bronze > silver && silver > gold : bronze < silver && silver < gold, info.id);
    }
});

test("a card allows three legs and one double, and keeps the best total", () => {
    const card = dailyCard(21_000);
    const events = dailyEvents(card.day);
    const hit = (i: number, boost: boolean) => ({ tier: "Gold" as const, boost, mark: targetMark(events[i], "Gold") });
    assert.equal(bankLeg(card, hit(0, true)), 1000);
    assert.throws(() => bankLeg(card, hit(1, true)));
    bankLeg(card, hit(1, false));
    assert.equal(bankLeg(card, hit(2, false)), 2000);
    assert.equal(card.best, 2000);
    assert.equal(card.record, 2000);
    assert.equal(card.completed, 1);
    assert.equal(circuitTotal(card), 2000);
    assert.throws(() => bankLeg(card, hit(2, false)));
});

test("yesterday's card keeps its record but not its legs", () => {
    const card = dailyCard(21_000);
    bankLeg(card, { tier: "Bronze", boost: false, mark: targetMark(dailyEvents(card.day)[0], "Bronze") });
    card.record = 750;
    assert.equal(dailyCard(21_000, card).legs.length, 1);
    const next = dailyCard(21_001, card);
    assert.deepEqual([next.legs.length, next.best, next.record], [0, null, 750]);
});

test("a damaged card is dropped, not trusted", () => {
    const bad = { day: 21_000, legs: [{ tier: "Diamond", boost: true, mark: 1 }], best: -4, record: "lots", completed: 1.5 } as never;
    assert.deepEqual(dailyCard(21_000, bad), { day: 21_000, legs: [], best: 0, record: 0, completed: 0 });
});
