import assert from "node:assert/strict";
import test from "node:test";
import { AIR, Bouncer, Brain, COUNT, LANDING, opening } from "../src/events/bounce";
import { rng } from "../src/characters/appearance";

/** A whole routine by somebody whose timing is `ms` out. */
function routine(ms: number, seed = 1, fps = 120, dare = 0.12, lift = 1) {
    const r = rng(seed * 7919 + 3);
    for (let i = 0; i < 5; i++) r();
    const slip = () => (Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) * ms) / 1000;
    const b = new Bouncer();
    b.lift = lift;
    const brain = new Brain(slip, () => dare);
    let t = 0;
    let down = 0;
    while (b.phase !== "done" && t < 90) {
        t += 1 / fps;
        b.step(1 / fps, brain.hands(b));
        if (b.phase === "down" && (down += 1 / fps) > 2) (b.up(1), (down = 0));
    }
    return { b, t };
}
const mid = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];

test("ten bounces, and higher every time if the pressing is right", () => {
    const { b, t } = routine(0);
    assert.equal(b.landings.length, COUNT);
    assert.ok(b.landings.every((l) => l.grade === "perfect"), JSON.stringify(b.landings));
    assert.ok(Math.abs(Math.max(...b.landings.map((l) => l.air)) - AIR.most) < 1e-9);
    assert.deepEqual(b.landings.map((l) => l.turns), [1, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    assert.ok(t > 18 && t < 30, `${t} s`);
});

test("the steadier the hands, the more it is worth", () => {
    const of = (ms: number) => mid(Array.from({ length: 41 }, (_, i) => routine(ms, i + 1).b.score));
    const [best, good, fair, new_] = [of(0), of(20), of(45), of(90)];
    assert.ok(best > good && good > fair && fair > new_, `${best} ${good} ${fair} ${new_}`);
    assert.ok(new_ > best * 0.25, `somebody new still gets somewhere: ${new_} of ${best}`);
});

test("it is the same routine whatever the screen is doing", () => {
    for (const fps of [60, 90, 144]) assert.ok(Math.abs(routine(0, 1, fps).b.score - routine(0).b.score) < 2.5, `${fps}: ${routine(0, 1, fps).b.score}`);
});

test("four times round needs the crowd", () => {
    assert.equal(opening(4, AIR.most), null);
    assert.ok(opening(4, AIR.most * 1.16)! < AIR.most * 1.16 - 0.05);
});

test("letting go when it says so lands them on their feet", () => {
    for (const turns of [1, 2, 3]) {
        const b = new Bouncer();
        b.step(AIR.first, { press: false, held: false, steer: 0 });
        while (b.phase === "bed") b.step(1 / 120, { press: Math.abs(b.toBottom) < 1 / 200, held: true, steer: 0 });
        b.air = [0, 1.2, 1.8, 2.4][turns];
        let held = true;
        while (b.phase === "air") {
            if (b.ifOpened() >= turns * Math.PI * 2 - 0.04) held = false;
            b.step(1 / 120, { press: false, held, steer: 0 });
        }
        assert.equal(b.landings[0].turns, turns);
        assert.ok(Math.abs(b.landings[0].off) < LANDING.perfect, `${b.landings[0].off}°`);
    }
});

test("a press just before they touch counts for the bed they are about to be in", () => {
    const b = new Bouncer();
    b.step(AIR.first, { press: false, held: false, steer: 0 });
    while (b.phase === "bed") b.step(1 / 120, { press: Math.abs(b.toBottom) < 1 / 200, held: false, steer: 0 });
    let early = false;
    while (b.phase === "air") {
        const press = !early && b.toBottom < 0.3;
        early ||= press;
        b.step(1 / 120, { press, held: false, steer: 0 });
    }
    assert.equal(b.pressed?.grade, "late");
    b.step(1 / 120, { press: true, held: true, steer: 0 });
    assert.ok(b.pressed!.ms < -250, "and there is only one press to a bed");
});

test("doing nothing at all is a routine too, if a dull one", () => {
    const b = new Bouncer();
    for (let i = 0; i < 120 * 60 && b.phase !== "done"; i++) b.step(1 / 120, { press: false, held: false, steer: 0 });
    assert.equal(b.phase, "done");
    assert.ok(b.landings.every((l) => l.turns === 0 && !l.fall));
});

test("trying is worth more than going up and down, even for somebody new", () => {
    const up = routine(90, 1, 120, 9).b.score;
    assert.ok(mid(Array.from({ length: 41 }, (_, i) => routine(90, i + 1).b.score)) > up, `${up}`);
});

test("holding on for ever ends badly, and not in the same way every time", () => {
    const b = new Bouncer();
    const falls = new Set<string>();
    for (let i = 0; i < 120 * 60 && b.phase !== "done"; i++) {
        b.step(1 / 120, { press: Math.abs(b.toBottom) < 1 / 200, held: true, steer: 0 });
        if (b.phase === "down") (falls.add(b.fallen!), b.up(0));
    }
    assert.ok(falls.size > 0);
    assert.ok(b.landings.every((l) => l.grade !== "perfect"));
});
