import assert from "node:assert/strict";
import { test } from "node:test";
import { BAR, Brain, GRIP, LAMP, Lift, PULL, SHOUT, TILT, ripe, risen, tight, type Happening } from "../src/events/lift";

const DT = 1 / 120;
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** One lift by somebody whose timings are out by up to `slop` seconds. */
function lift(kg: number, seed: number, slop: number, { window = 1, will = 0.4, brain }: { window?: number; will?: number; brain?: (l: Lift) => ReturnType<Brain["hands"]> } = {}): { l: Lift; seen: Happening[]; secs: number } {
    const luck = seeded(seed + 11);
    const l = new Lift(kg, luck);
    const b = new Brain(() => (luck() + luck() + luck() - 1.5) * 1.6 * slop, 0.1 + slop);
    const seen: Happening[] = [];
    l.begin();
    let secs = 0;
    for (; secs < 30 && l.phase !== "good" && l.phase !== "lost"; secs += DT) seen.push(...l.step(DT, (brain ?? ((x: Lift) => b.hands(x)))(l), window, will));
    return { l, seen, secs };
}
const share = (kg: number, slop: number, more = {}) => Array.from({ length: 80 }, (_, i) => lift(kg, 100 + i * 37, slop, more).l.phase === "good").filter(Boolean).length / 80;

test("the bar comes up smoothly, and is where it should be at the moment to let go", () => {
    for (const kg of [80, 150, 225, 260]) {
        assert.equal(risen(kg, 0), 0);
        assert.ok(Math.abs(risen(kg, ripe(kg)) - 1) < 1e-9);
        for (let t = 0; t < ripe(kg); t += DT) assert.ok(risen(kg, t + DT) >= risen(kg, t) - 1e-9 && risen(kg, t + DT) - risen(kg, t) < 0.04, `${kg} kg at ${t}`);
    }
});

test("more on the bar is harder in every way that is written down", () => {
    for (let kg = BAR.low; kg < BAR.high; kg += BAR.step) {
        assert.ok(tight(kg + BAR.step) <= tight(kg));
        assert.ok(ripe(kg + BAR.step) >= ripe(kg));
    }
    assert.ok(PULL.good * tight(BAR.high) > 0.025, "nobody is asked to be nearer than the frame they saw it in");
});

test("a perfect lift passes through every stage, in order, and nothing else", () => {
    const { l, seen, secs } = lift(150, 3, 0);
    assert.equal(l.phase, "good");
    const kinds = seen.map((e) => e.kind);
    assert.deepEqual(kinds.filter((k) => k !== "shout"), ["grip", "under", "up", "lamp", "lamp", "lamp", "good"]);
    assert.ok(kinds.filter((k) => k === "shout").length >= 3);
    assert.ok(l.shouts.every((s) => s.grade === "perfect"));
    assert.ok(secs > 5 && secs < 9, `${secs} s`);
    assert.ok(l.worst < TILT.still);
});

test("naming a weight is a real gamble: the same hands get less far with more on", () => {
    assert.equal(share(140, 0.045), 1, "an ordinary evening lifts an ordinary weight");
    assert.ok(share(200, 0.02) > 0.9);
    const steep = [180, 200, 215, 230].map((kg) => share(kg, 0.045));
    for (let i = 1; i < steep.length; i++) assert.ok(steep[i] <= steep[i - 1] + 0.05, steep.join(" "));
    assert.ok(steep[0] > 0.85 && steep[3] < 0.15, steep.join(" "));
    assert.ok(share(110, 0.09) > 0.9, "and a first evening lifts something");
});

test("the crowd is worth something, and SHOWTIME is worth more", () => {
    assert.ok(share(225, 0.02, { window: 1.4, will: 1 }) > share(225, 0.02) + 0.2);
});

test("each way of losing it is its own fault", () => {
    const end = (kg: number, brain: (l: Lift) => { press: boolean; held: boolean; steer: number }) => lift(kg, 5, 0, { brain }).l;
    const good = new Brain(() => 0);
    assert.equal(end(150, () => ({ press: false, held: false, steer: 0 })).fall, "nothing", "never took hold");
    assert.equal(end(150, (l) => ({ ...good.hands(l), held: l.phase === "pull" && l.t < 0.3 })).fall, "nothing", "let go before it had left the floor");
    assert.equal(end(150, (l) => ({ ...good.hands(l), held: true })).fall, "over", "never let go");
    assert.equal(end(190, (l) => ({ ...good.hands(l), press: l.phase === "grip" && l.next <= 0 })).fall, "flat", "never pushed");
    assert.equal(end(190, (l) => ({ ...good.hands(l), steer: l.phase === "pull" ? 0 : -Math.sign(l.tilt || 1) })).fall, "plates", "steered into it");
});

test("a rival who is not going to make it does not make it, in the way that was chosen", () => {
    for (const fall of ["nothing", "over", "flat", "plates"] as const)
        for (const kg of [100, 140, 180, 220]) for (let seed = 1; seed < 6; seed++) {
            const b = new Brain(() => 0.01, 0.1, fall);
            assert.equal(lift(kg, seed, 0, { window: 1.35, will: 0.6, brain: (l) => b.hands(l) }).l.fall, fall, `${kg} kg`);
        }
});

test("mashing does not help: a push that nobody shouted for costs something", () => {
    const every = (kg: number, hz: number) => {
        const good = new Brain(() => 0);
        let n = 0;
        return lift(kg, 9, 0, { brain: (l) => ({ ...good.hands(l), press: l.phase === "stand" ? n++ % Math.round(120 / hz) === 0 : good.hands(l).press }) }).l;
    };
    assert.notEqual(every(200, 12).phase, "good");
    assert.equal(lift(200, 9, 0).l.phase, "good");
});

test("the picture, being late, does not count against anybody", () => {
    const lag = 0.05;
    const good = new Brain(() => 0);
    // (they act on what they can see, which is where everything was a moment ago)
    const seen = (x: Lift) => new Proxy(x, { get: (o, k) => (k === "next" ? o.next + lag : Reflect.get(o, k, o)) });
    const { l } = lift(150, 3, 0, { brain: (x) => ({ ...good.hands(seen(x)), lag }) });
    assert.equal(l.phase, "good");
    assert.ok(Math.abs(l.took!.ms) < 20 && Math.abs(l.let!.ms) < 20);
});

test("three lamps take a second and a half of keeping still, and the marks take one to reach", () => {
    assert.equal(LAMP * 3, 1.5);
    assert.ok(GRIP.at > 0.8 && GRIP.at < 1.4);
    assert.ok(SHOUT.every > 2 * SHOUT.ok + 0.2, "there is no answering two shouts at once");
});
