import assert from "node:assert/strict";
import { test } from "node:test";
import { drawNight, LENGTH, minutes, TOGETHER } from "../src/game/playlist";
import { EVENT_ORDER, type EventId } from "../src/game/types";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const isRace = (id: string) => TOGETHER.includes(id as EventId);

test("a party night is seven different events with the show in the middle, in and out on a race", () => {
    for (let seed = 1; seed < 600; seed++) {
        const night = drawNight(seeded(seed));
        assert.equal(night.length, 8);
        assert.equal(new Set(night).size, 8);
        assert.equal(night[3], "halfTime");
        assert.ok(isRace(night[0]) && isRace(night[7]));
        assert.notEqual(night[0], "relay", "the relay takes a word of explaining");
        assert.ok(!night.some((id, i) => i > 1 && [id, night[i - 1], night[i - 2]].every((x) => x !== "halfTime" && !isRace(x))), "never three in a row where somebody is waiting");
    }
});

test("whatever is drawn, it takes between twenty and thirty minutes", () => {
    for (let seed = 1; seed < 600; seed++)
        for (const players of [2, 3, 4]) {
            const long = minutes(drawNight(seeded(seed)), players);
            assert.ok(long >= 19.5 && long <= 30, `${long.toFixed(1)} minutes for ${players}`);
        }
    for (const id of EVENT_ORDER) assert.ok(LENGTH[id].every((s) => s > 20 && s < 300), id);
});

test("the next night brings out what the last one left in the drum", () => {
    for (let seed = 1; seed < 200; seed++) {
        const last = drawNight(seeded(seed));
        const missed = EVENT_ORDER.filter((id) => !last.includes(id));
        const next = drawNight(seeded(seed + 1000), last);
        assert.ok(missed.every((id) => next.includes(id)), `${missed} not in ${next}`);
    }
});
