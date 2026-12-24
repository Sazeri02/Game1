import assert from "node:assert/strict";
import { test } from "node:test";
import { ACHIEVEMENTS, earnedBy, type Achievement, type Occasion } from "../src/game/achievements";
import { EVENT_ORDER, type EventId } from "../src/game/types";

/** A finished event: `value` for the player at `rank` of eight. */
const event = (eventId: EventId, rank: number, value: number, stats: Record<string, number> = {}, extra: Partial<Occasion> = {}): Occasion => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ competitor: { id: `c${i}`, isPlayer: i === rank - 1 } as any, rank: i + 1, value: i === rank - 1 ? value : value + (i + 1 - rank) * 0.1, display: "" }));
    return { o: { eventId, rows, playerRow: rows[rank - 1], newRecord: false, personalBest: false, stats }, party: false, wet: false, stars: 0, marks: 1, events: EVENT_ORDER.length, better: false, ...extra };
};
const all = ACHIEVEMENTS as readonly Achievement[];

test("the board has the size Steam was told, and every name and id is its own", () => {
    // (docs/steam/achievements.md is made from this list: npm run steam:files)
    assert.equal(all.length, 38);
    assert.equal(new Set(all.map((a) => a.id)).size, all.length);
    assert.equal(new Set(all.map((a) => a.name)).size, all.length);
    for (const a of all) {
        assert.match(a.id, /^[A-Z][A-Z0-9_]{2,31}$/);
        assert.ok(a.name.length <= 32 && a.what.length <= 90, a.id);
    }
});

test("a third of them come in anybody's first hour", () => {
    assert.ok(all.filter((a) => a.early).length >= all.length / 3);
});

test("a last place is a last place, and still a finish", () => {
    const won = earnedBy(event("sprint", 8, 14));
    assert.deepEqual(won.sort(), ["FIRST_EVENT", "LAST"]);
});

test("winning brings the medal and the gold together", () => {
    const won = earnedBy(event("sprint", 1, 9.9, {}, { wet: true }));
    for (const id of ["FIRST_MEDAL", "FIRST_GOLD", "RAIN_GOLD"] as const) assert.ok(won.includes(id), id);
    assert.ok(!won.includes("CLOSE"), "a tenth is not a vest");
});

test("no mark at all has its own reward, and earns nothing else that needs one", () => {
    const x = event("longJump", 8, NaN);
    assert.deepEqual(earnedBy(x).sort(), ["FIRST_EVENT", "NO_MARK"]);
});

test("by a vest: three hundredths, in a race", () => {
    const x = event("swim", 1, 21.5);
    x.o.rows[1].value = 21.53;
    assert.ok(earnedBy(x).includes("CLOSE"));
    x.o.rows[1].value = 21.54;
    assert.ok(!earnedBy(x).includes("CLOSE"));
    const y = event("javelin", 1, 80);
    y.o.rows[1].value = 79.99;
    assert.ok(!earnedBy(y).includes("CLOSE"));
});

test("the ones for a particular event are not handed out in another", () => {
    const everything = { showboat: 2, knocks: 0, greedTurns: 3, reaction: 0.12 };
    assert.ok(!earnedBy(event("swim", 1, 21, everything)).some((id) => ["SHOWBOAT", "CLEAN_HURDLES", "EXTRA_TURN", "SIX_METRES"].includes(id)));
    assert.ok(earnedBy(event("poleVault", 3, 6)).includes("SIX_METRES"));
    assert.ok(!earnedBy(event("javelin", 3, 60)).includes("SIX_METRES"));
});

test("the whole programme means every event there is", () => {
    assert.ok(!earnedBy(event("dive", 4, 200, {}, { marks: EVENT_ORDER.length - 1 })).includes("ALL_EVENTS"));
    assert.ok(earnedBy(event("dive", 4, 200, {}, { marks: EVENT_ORDER.length })).includes("ALL_EVENTS"));
});
