import assert from "node:assert/strict";
import { test } from "node:test";
import { Championship } from "../src/game/championship";
import { EVENT_INFOS, formatValue, isBetter, rankRows, type Competitor } from "../src/game/types";

const who = (id: string, extra: Partial<Competitor> = {}) => ({ id, name: id, isPlayer: false, skill: 0.5, nation: { code: id, name: id }, ...extra }) as unknown as Competitor;

test("marks are printed the way the scoreboard prints them", () => {
    assert.equal(formatValue(EVENT_INFOS.sprint, 9.876), "9.88");
    assert.equal(formatValue(EVENT_INFOS.longJump, 8.1), "8.10 m");
    assert.equal(formatValue(EVENT_INFOS.archery, 54.6), "55");
    assert.equal(formatValue(EVENT_INFOS.dive, 241.5), "241.50");
    assert.equal(formatValue(EVENT_INFOS.sprint, NaN), "DNF");
    assert.equal(formatValue(EVENT_INFOS.javelin, NaN), "NM");
    assert.equal(formatValue(EVENT_INFOS.archery, NaN), "0");
});

test("low times and long throws are better; a mark beats no mark", () => {
    assert.ok(isBetter(EVENT_INFOS.sprint, 9.9, 10));
    assert.ok(isBetter(EVENT_INFOS.hammer, 80, 79));
    assert.ok(!isBetter(EVENT_INFOS.sprint, NaN, 10));
    assert.ok(isBetter(EVENT_INFOS.sprint, 20, NaN));
    assert.ok(!isBetter(EVENT_INFOS.sprint, 10, 10));
});

test("ranking: best first, no mark last, ties shared, tie-breaks honoured", () => {
    const rows = rankRows(EVENT_INFOS.poleVault, [
        { competitor: who("a"), value: NaN },
        { competitor: who("b"), value: 5.6, tie: 2 },
        { competitor: who("c"), value: 5.8, tie: 1 },
        { competitor: who("d"), value: 5.6, tie: 1 },
        { competitor: who("e"), value: 5.6, tie: 2 },
    ]);
    assert.deepEqual(rows.map((r) => [r.competitor.id, r.rank]), [["c", 1], ["d", 2], ["b", 3], ["e", 3], ["a", 5]]);
    assert.equal(rows[0].display, "5.80 m");
    const race = rankRows(EVENT_INFOS.sprint, [{ competitor: who("a"), value: 10.2 }, { competitor: who("b"), value: 9.9 }, { competitor: who("c"), value: 10.2 }]);
    assert.deepEqual(race.map((r) => [r.competitor.id, r.rank]), [["b", 1], ["a", 2], ["c", 2]]);
});

test("the medal table: gold before silver before bronze, then placing points", () => {
    const people = ["FRA", "GBR", "USA", "KEN"].map((code, i) => ({ id: code, name: code, nation: code, appearance: {} as never, isPlayer: i === 1, skill: 0.5 }));
    const result = (eventId: "sprint" | "hurdles", order: string[]) => ({ eventId, newRecord: false, personalBest: false, rows: order.map((id, i) => ({ id, value: 10 + i, display: "", rank: i + 1 })) });
    const ch = new Championship({} as never, { party: false, difficulty: "normal", events: ["sprint", "hurdles", "swim"], field: people, results: [result("sprint", ["GBR", "USA", "KEN", "FRA"]), result("hurdles", ["KEN", "USA", "GBR", "FRA"])], hype: [0, 0, 0], savedAt: 0 });
    const table = ch.medalTable();
    assert.deepEqual(table.map((r) => r.gold), [1, 1, 0, 0]);
    // KEN and GBR both have a gold and a bronze, and 14 points each: the player's row leads the tie
    assert.equal(table[0].isPlayer, true);
    assert.equal(ch.index, 2);
    assert.equal(ch.next, "swim");
    assert.equal(ch.playerMedal("sprint"), "gold");
    assert.equal(ch.playerMedal("hurdles"), "bronze");
});
