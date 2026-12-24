import { REACH } from "../src/game/circuitMarks";
import assert from "node:assert/strict";
import { test } from "node:test";
import { LIST, NOTES, TOTAL_STARS, TOTAL_TICKS } from "../src/game/notes";
import { EVENT_INFOS, EVENT_ORDER, type EventId, type EventOutcome } from "../src/game/types";

const outcome = (eventId: EventId, value: number, rank: number, stats: Record<string, number> = {}) =>
    ({ eventId, rows: [], playerRow: { value, rank, display: "", competitor: {} }, newRecord: false, personalBest: false, stats }) as unknown as EventOutcome;

test("every event has three notes from the coach and three from Babs, with their own ids", () => {
    for (const id of EVENT_ORDER)
        for (const list of [NOTES[id], LIST[id]]) {
            assert.equal(list.length, 3, id);
            assert.equal(new Set(list.map((n) => n.id)).size, 3, id);
            assert.ok(list.every((n) => n.text.length > 5 && n.text.length < 64), id);
        }
    assert.equal(TOTAL_STARS, 3 * EVENT_ORDER.length);
    assert.equal(TOTAL_TICKS, 3 * EVENT_ORDER.length);
});

test("Babs asks for more than the coach did, and not for more than there is", () => {
    for (const id of EVENT_ORDER) {
        const low = EVENT_INFOS[id].better === "low";
        const { best, most } = REACH[id];
        // (each event's own mark is on both lists: the coach's is well inside it, Babs's nearly at the end)
        const meets = (list: typeof NOTES, value: number) => list[id].some((n) => n.check(outcome(id, value, 2)));
        assert.ok(meets(LIST, most), `${id}: nobody could do it`);
        assert.ok(!meets(LIST, low ? best * 1.03 : best * 0.9), `${id}: too kind`);
    }
});

test("no mark earns no note that depends on one, and no check throws", () => {
    for (const id of EVENT_ORDER) {
        const none = { eventId: id, rows: [], newRecord: false, personalBest: false, stats: {} } as unknown as EventOutcome;
        for (const n of [...NOTES[id], ...LIST[id]]) assert.equal(n.check(none), false, `${id}.${n.id}`);
    }
});

test("a world-beating mark earns the marks-based notes", () => {
    const best = (id: EventId) => outcome(id, EVENT_INFOS[id].record, 1, { reaction: 0.12 });
    assert.ok(NOTES.sprint[0].check(best("sprint")));
    assert.ok(NOTES.sprint[1].check(best("sprint")));
    for (const id of ["hurdles", "longJump", "javelin", "swim", "hammer", "poleVault", "dive", "archery"] as const) assert.ok(NOTES[id][0].check(best(id)), id);
});
