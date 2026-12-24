import assert from "node:assert/strict";
import { test } from "node:test";
import { AIMS, REACH } from "../src/game/circuitMarks";
import { AWARDS, LEGS, ROUTES, RULES, RULE_IDS, TIERS, bankLeg, bestMark, circuitPoints, circuitTotal, dailyCard, dailyEvents, honest, honestWeek, keepUp, mostPoints, packCard, possible, routeOf, ruleOf, running, targetMark, unpackCard, weekOf, weekScore, weekday, type CircuitLeg, type CircuitSave, type Tier } from "../src/game/circuitRules";
import { EVENT_INFOS, EVENT_ORDER, type EventId } from "../src/game/types";

const FIRST = Math.floor(Date.UTC(2027, 5, 14) / 86_400_000);
const year = Array.from({ length: 365 }, (_, i) => FIRST + i);
const low = (id: EventId) => EVENT_INFOS[id].better === "low";
const over = (id: EventId, a: number, b: number) => (low(id) ? a < b : a > b);

test("365 days: three different events each, and no route or rule again within a month", () => {
    const seen = new Map<string, number>();
    const rules = new Map<string, number>();
    const how = new Map<string, number>();
    const weekdays = new Map<string, Set<number>>();
    for (const day of year) {
        const r = routeOf(day);
        assert.equal(new Set(r.events).size, LEGS);
        const key = [...r.events].sort().join();
        assert.ok(day - (seen.get(key) ?? -Infinity) > 31, `${key} came round after ${day - seen.get(key)!} days`);
        seen.set(key, day);
        assert.ok(day - (rules.get(r.rule) ?? -Infinity) > 7, `${r.rule} came round after ${day - rules.get(r.rule)!} days`);
        weekdays.set(r.rule, (weekdays.get(r.rule) ?? new Set()).add(weekday(day)));
        rules.set(r.rule, day);
        how.set(`${r.hours} ${r.wet}`, 1);
        // the evening never goes backwards, and it does not rain indoors
        const at = r.hours.map((x) => ["day", "dusk", "night"].indexOf(x));
        assert.ok(at[0] <= at[1] && at[1] <= at[2]);
        r.events.forEach((id, i) => assert.ok(!r.wet[i] || EVENT_INFOS[id].venue === "stadium"));
        const fits = (RULES[r.rule] as { fits?: (e: readonly EventId[]) => boolean }).fits;
        assert.ok(fits?.(r.events) ?? true, `${r.rule} does nothing for ${r.events}`);
    }
    assert.ok(seen.size > 90, `${seen.size} different routes`);
    assert.ok(how.size > 15);
    for (const id of RULE_IDS) assert.ok(weekdays.get(id)!.size >= 4, `${id} only ever falls on ${weekdays.get(id)!.size} days of the week`);
});

test("365 days: neighbours share one event at most, and every event has its share of the year", () => {
    const count = Object.fromEntries(EVENT_ORDER.map((id) => [id, 0])) as Record<EventId, number>;
    let twice = 0;
    for (const day of year) {
        const today = dailyEvents(day);
        for (const id of today) count[id]++;
        if (today.filter((id) => dailyEvents(day + 1).includes(id)).length > 1) twice++;
    }
    assert.ok(twice <= 4, `${twice} days in the year repeat two events`);
    const fair = (365 * LEGS) / EVENT_ORDER.length;
    for (const id of EVENT_ORDER) assert.ok(count[id] > fair * 0.65 && count[id] < fair * 1.4, `${id}: ${count[id]} days of ${fair.toFixed(0)}`);
});

test("365 days: no target asks for what cannot be done, and none is given away", () => {
    for (const day of year)
        for (const [leg, id] of dailyEvents(day).entries()) {
            const [bronze, silver, gold] = TIERS.map((tier) => targetMark(day, leg, tier));
            const where = `${id} on ${day} (${routeOf(day).rule}${routeOf(day).wet[leg] ? ", rain" : ""})`;
            assert.ok(over(id, silver, bronze) && over(id, gold, silver), `${where}: ${bronze} ${silver} ${gold}`);
            // gold leaves room under the best there is...
            const best = bestMark(day, leg);
            assert.ok(over(id, best, gold), `${where}: gold ${gold}, and the best there is is ${best}`);
            // ...and is never softer than the same event on an ordinary day by more than the day accounts for
            assert.ok(Math.abs(gold / AIMS[id][2] - best / REACH[id].best) < 0.03, where);
        }
});

test("the same day is the same day on every computer", () => {
    // (a change here changes what everybody is playing today: raise the first number in ROUTES)
    const print = (day: number) => `${routeOf(day).events} ${routeOf(day).hours} ${routeOf(day).rule}`;
    const before = year.slice(0, 40).map(print);
    for (const day of [...year].reverse()) routeOf(day);
    assert.deepEqual(year.slice(0, 40).map(print), before);
});

const at = (day: number, leg: number, tier: Tier, by = 0): number => targetMark(day, leg, tier) + (low(dailyEvents(day)[leg]) ? by : -by);

test("a target is met on the printed mark, doubling doubles it, and style is worth up to a hundred", () => {
    for (const day of year.slice(0, 60))
        for (let leg = 0; leg < LEGS; leg++) {
            const id = dailyEvents(day)[leg];
            const worth = (ruleOf(day).worth?.[leg] ?? 1) as number;
            for (const tier of TIERS) {
                const score = (mark: number | null, boost = false) => circuitPoints(day, leg, { tier, boost, mark });
                const met = score(at(day, leg, tier));
                assert.ok(met >= AWARDS[tier] * worth && met <= AWARDS[tier] * worth + 100);
                assert.equal(score(at(day, leg, tier), true) - met, AWARDS[tier] * worth);
                assert.equal(score(at(day, leg, tier, 1), true), 0);
                if (id !== "archery" && id !== "dive") {
                    assert.equal(score(at(day, leg, tier, 0.004)), met);
                    assert.equal(score(at(day, leg, tier, 0.006)), 0);
                }
                for (const none of [null, NaN, Infinity]) assert.equal(score(none), 0);
            }
            assert.equal(circuitPoints(day, leg, { tier: "Bronze", boost: false, mark: targetMark(day, leg, "Bronze") }), AWARDS.Bronze * worth);
            assert.equal(circuitPoints(day, leg, { tier: "Gold", boost: false, mark: bestMark(day, leg) }), AWARDS.Gold * worth + 100);
        }
});

const gold = (day: number, leg: number, boost = false): CircuitLeg => ({ tier: "Gold", boost, mark: targetMark(day, leg, "Gold") });
const usual = year.find((day) => routeOf(day).rule === "fast")!;

test("a card allows three legs and one double, and keeps the best total", () => {
    const card = dailyCard(usual);
    const one = bankLeg(card, gold(usual, 0, true));
    assert.ok(one >= 1000);
    assert.throws(() => bankLeg(card, gold(usual, 1, true)));
    bankLeg(card, gold(usual, 1));
    const all = bankLeg(card, gold(usual, 2));
    assert.ok(all >= 2000 && all <= mostPoints(usual));
    assert.deepEqual([card.best, card.record, card.completed, circuitTotal(card)], [all, all, 1, all]);
    assert.equal(card.week.days[weekday(usual)], all);
    assert.throws(() => bankLeg(card, gold(usual, 2)));
});

test("when the double has been mislaid, nobody has one", () => {
    const day = year.find((d) => routeOf(d).rule === "noDouble")!;
    assert.throws(() => bankLeg(dailyCard(day), gold(day, 0, true)));
    assert.deepEqual(dailyCard(day, { ...dailyCard(day), legs: [gold(day, 0, true)] }).legs, []);
});

test("yesterday's card keeps its record, its week and its streak, but not its legs", () => {
    const card = dailyCard(usual);
    bankLeg(card, gold(usual, 0));
    card.record = 750;
    assert.equal(dailyCard(usual, card).legs.length, 1);
    const next = dailyCard(usual + 1, card);
    assert.deepEqual([next.legs.length, next.best, next.record], [0, null, 750]);
});

test("a damaged card, or one from before the routes changed, is dropped and not trusted", () => {
    const empty = (day: number): CircuitSave => ({ day, routes: ROUTES, legs: [], helped: false, best: null, record: 0, completed: 0, streak: { n: 0, longest: 0, last: 0, spared: false }, week: { id: weekOf(day), days: [0, 0, 0, 0, 0, 0, 0] } });
    const bad = { day: usual, routes: ROUTES, legs: [{ tier: "Diamond", boost: true, mark: 1 }], best: -4, record: "lots", completed: 1.5, streak: 7, week: { id: weekOf(usual), days: [1, 2] } } as never;
    assert.deepEqual(dailyCard(usual, bad), { ...empty(usual), best: 0 });
    // as the last version kept it: the all-time numbers stay, an unfinished run on other events does not
    const old = { day: usual, legs: [{ tier: "Gold", boost: true, mark: 9.9 }], best: 1500, record: 2000, completed: 31 } as never;
    assert.deepEqual(dailyCard(usual, old), { ...empty(usual), record: 2000, completed: 31 });
    // nobody has scored more than there is, whatever the file says
    assert.equal(dailyCard(usual, { ...empty(usual), best: 1e9, week: { id: weekOf(usual), days: [9e9, 0, 0, 0, 0, 0, 0] } }).week.days[0], mostPoints(usual - weekday(usual)));
});

test("a missed day is let off; two in a row are not", () => {
    let s = { n: 0, longest: 0, last: 0, spared: false };
    for (const day of [100, 101, 102]) s = keepUp(s, day);
    assert.deepEqual(s, { n: 3, longest: 3, last: 102, spared: false });
    assert.deepEqual(keepUp(s, 102), s, "twice in a day counts once");
    s = keepUp(s, 104);
    assert.deepEqual(s, { n: 4, longest: 4, last: 104, spared: true });
    assert.deepEqual([running(s, 105), running(s, 106), running(s, 107)], [4, 4, 0]);
    assert.deepEqual(keepUp(s, 107), { n: 1, longest: 4, last: 107, spared: false });
    // a clock that has been put back does not make a run
    assert.equal(keepUp(s, 90).n, 1);
});

test("weeks run from Monday to Sunday, and the best five days count", () => {
    const monday = Math.floor(Date.UTC(2027, 5, 14) / 86_400_000);
    assert.equal(weekday(monday), 0);
    assert.equal(weekday(monday + 6), 6);
    assert.equal(weekOf(monday), weekOf(monday + 6));
    assert.equal(weekOf(monday + 7), weekOf(monday) + 1);
    assert.equal(monday, weekOf(monday) * 7 - 3);
    assert.equal(weekScore([100, 0, 900, 300, 200, 500, 400]), 2300);
});

test("a score has to add up, and be possible, to be believed", () => {
    for (const day of year.slice(0, 90)) {
        const no = !!ruleOf(day).noDouble;
        const legs = [gold(day, 0, !no), gold(day, 1), gold(day, 2)];
        const score = circuitTotal({ day, legs });
        const up = packCard({ legs });
        assert.ok(up.length <= 64 && up.every((n) => Number.isInteger(n) && Math.abs(n) < 2 ** 31));
        assert.ok(honest(day, score, up), `day ${day}`);
        assert.ok(!honest(day, score + 1, up));
        assert.ok(!honest(day, 99_999, up));
        assert.ok(!honest(day, score, []));
        assert.ok(!honest(day, score, [ROUTES - 1, ...up.slice(1)]));
        // a mark that adds up, and that nobody could have made
        const magic = legs.map((l, i) => (i ? l : { ...l, mark: low(dailyEvents(day)[0]) ? 1 : 9999 }));
        assert.ok(!honest(day, circuitTotal({ day, legs: magic }), packCard({ legs: magic })));
        assert.ok(!honest(day, 0, packCard({ legs: legs.map((l) => ({ ...l, boost: true, mark: null })) })), "three doubles");
    }
    assert.deepEqual(unpackCard(packCard({ legs: [{ tier: "Silver", boost: true, mark: 9.87 }, { tier: "Gold", boost: false, mark: null }, gold(usual, 2)] }))!.slice(0, 2), [{ tier: "Silver", boost: true, mark: 9.87 }, { tier: "Gold", boost: false, mark: null }]);
    const week = weekOf(usual);
    assert.ok(honestWeek(week, 2300, [100, 0, 900, 300, 200, 500, 400]));
    assert.ok(!honestWeek(week, 2400, [100, 0, 900, 300, 200, 500, 400]));
    assert.ok(!honestWeek(week, 20_000, [20_000, 0, 0, 0, 0, 0, 0]));
});

test("every mark the game can make is possible, and silly ones are not", () => {
    for (const id of EVENT_ORDER) {
        assert.ok(possible(id, REACH[id].best) && possible(id, REACH[id].most), id);
        assert.ok(possible(id, AIMS[id][0]), id);
        assert.ok(!possible(id, low(id) ? REACH[id].most * 0.9 : REACH[id].most * 1.1), id);
        assert.ok(!possible(id, NaN) && !possible(id, -1));
    }
});
