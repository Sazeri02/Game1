import assert from "node:assert/strict";
import { test } from "node:test";
import { MEDAL_LINE } from "../src/game/medalLine";
import { medalLine, prepareFieldFor, rivalCompetitor, RIVALS, settle, STRONGEST, WEAKEST } from "../src/game/rivals";
import { BY_ITSELF, FACTOR } from "../tools/lib/settings.mjs";
import { DIFFICULTIES, EVENT_ORDER, type Competitor, type EventId } from "../src/game/types";

const field = (skills: number[]) => skills.map((skill, i) => ({ ...rivalCompetitor(RIVALS[i], "normal"), skill })) as Competitor[];
/** How strong a field is at an event, from the best down, averaged over many draws: seven people, or three pairs. */
const strengths = (event: EventId, difficulty: (typeof DIFFICULTIES)[number]) => {
    const relay = event === "relay";
    const sum = Array.from({ length: relay ? 3 : 7 }, () => 0);
    for (let k = 0; k < 60; k++) {
        const f = Array.from({ length: relay ? 6 : 7 }, (_, i) => rivalCompetitor(RIVALS[(i + k) % RIVALS.length], difficulty));
        prepareFieldFor(f, event, difficulty);
        let all = f.map((c) => c.skill).sort((a, b) => b - a);
        // (strong with weak, and settled by the pair: src/events/relay.ts)
        const [top, tail] = medalLine(event, difficulty);
        if (relay) all = [0, 1, 2].map((i) => (all[i] + all[5 - i]) / 2).sort((a, b) => b - a).map((s, i) => s - top - (tail * i) / 2);
        all.forEach((s, i) => (sum[i] += s / 60));
    }
    return sum;
};

test("the two best keep their strength, and the field thins out behind them", () => {
    const f = field([0.5, 0.9, 0.7, 0.6, 0.8]);
    settle(f, [0.1, 0.4]);
    assert.deepEqual(f.map((c) => +c.skill.toFixed(3)), [-0.096, 0.8, 0.2, 0.052, 0.7]);
});

test("nobody is sent to a Games who cannot do it, and nobody is stronger than the strongest", () => {
    const f = field([0.2, 0.9]);
    settle(f, [9, 0]);
    assert.deepEqual(f.map((c) => c.skill), [WEAKEST, WEAKEST]);
    settle(f, [-9, 0]);
    assert.deepEqual(f.map((c) => c.skill), [STRONGEST, STRONGEST]);
});

test("a player is never made weaker or stronger", () => {
    const f = field([0.5, 0.6, 0.7]);
    f[0].isPlayer = true;
    settle(f, [0.2, 0.5]);
    assert.equal(f[0].skill, 0.5);
});

test("every event has its own numbers at every setting, and the settings stay in order", () => {
    for (const id of EVENT_ORDER) {
        for (const d of DIFFICULTIES) assert.equal(MEDAL_LINE[id][d].length, 2, `${id} ${d}`);
        const by = DIFFICULTIES.map((d, i) => strengths(id, d).map((s) => s + BY_ITSELF[id] * FACTOR[i]));
        for (let i = 1; i < by.length; i++) {
            for (const [place, name] of [[0, "gold"], [2, "bronze"]] as const) {
                const [now, before] = [by[i][place], by[i - 1][place]];
                assert.ok(now > before + 0.02, `${id}: ${name} on ${DIFFICULTIES[i]} (${now.toFixed(2)}) is no harder than on ${DIFFICULTIES[i - 1]} (${before.toFixed(2)})`);
            }
        }
    }
});
