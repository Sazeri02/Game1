import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTES, TOTAL_STARS, UNLOCKS } from "../src/game/notes";
import { EVENT_INFOS, EVENT_ORDER, type EventId, type EventOutcome } from "../src/game/types";

const outcome = (eventId: EventId, value: number, rank: number, stats: Record<string, number> = {}) =>
    ({ eventId, rows: [], playerRow: { value, rank, display: "", competitor: {} }, newRecord: false, personalBest: false, stats }) as unknown as EventOutcome;

test("every event has three notes with their own ids", () => {
    for (const id of EVENT_ORDER) {
        assert.equal(NOTES[id].length, 3, id);
        assert.equal(new Set(NOTES[id].map((n) => n.id)).size, 3, id);
        assert.ok(NOTES[id].every((n) => n.text.length > 5));
    }
    assert.equal(TOTAL_STARS, 3 * EVENT_ORDER.length);
});

test("no mark earns no note that depends on one, and no check throws", () => {
    for (const id of EVENT_ORDER) {
        const none = { eventId: id, rows: [], newRecord: false, personalBest: false, stats: {} } as unknown as EventOutcome;
        for (const n of NOTES[id]) assert.equal(n.check(none), false, `${id}.${n.id}`);
    }
});

test("a world-beating mark earns the marks-based notes", () => {
    const best = (id: EventId) => outcome(id, EVENT_INFOS[id].record, 1, { reaction: 0.12 });
    assert.ok(NOTES.sprint[0].check(best("sprint")));
    assert.ok(NOTES.sprint[1].check(best("sprint")));
    for (const id of ["hurdles", "longJump", "javelin", "swim", "hammer", "poleVault", "dive", "archery"] as const) assert.ok(NOTES[id][0].check(best(id)), id);
});

test("unlocks climb, and the last is within reach", () => {
    const at = UNLOCKS.map((u) => u.stars);
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    assert.ok(at[at.length - 1] <= TOTAL_STARS);
    assert.equal(new Set(UNLOCKS.map((u) => u.id)).size, UNLOCKS.length);
});
