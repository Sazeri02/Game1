import assert from "node:assert/strict";
import { test } from "node:test";
import { CLAYS, COLD, GUN, Marksman, PARTS, PERFECT, PLAN, RING, ROUND, Range, Shooter, WORTH, across, flown, flying, programme, when, worth, type Aim, type Clay, type Part, type Shot } from "../src/events/clays";

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const FROM: Record<Part, number> = { singles: 0, pairs: PLAN.singles, flurry: PLAN.singles + 2 * PLAN.pairs };

/** One person, one part, whatever the hands do. */
function part(range: Range, s: Shooter, hands: (range: Range, s: Shooter, dt: number) => Aim, dt = 1 / 120): Shot[] {
    const out: Shot[] = [];
    for (let i = 0; i < 90 / dt && range.phase !== "over"; i++) {
        for (const e of range.step(dt)) {
            if (e.kind === "call") out.push(...s.call());
            if (e.kind === "throw") s.thrown(e.clay);
            if (e.kind === "gone") s.gone(e.clay);
        }
        out.push(...s.step(dt, range, hands(range, s, dt)));
    }
    return out;
}
const whole = (seed: number, slop: number, dt = 1 / 120, dare = true) => {
    const luck = seeded(seed * 77 + 13);
    const n = () => (luck() + luck() + luck() - 1.5) * 1.6 * slop;
    const m = new Marksman(() => n(), () => 0.2 + Math.abs(n()), () => dare);
    const s = new Shooter();
    for (const p of PARTS) part(new Range(programme(p, luck), FROM[p]), s, (r, who, d) => m.aim(who, r, d), dt);
    return s;
};
const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
const idle: Aim = { way: 0, press: false };

test("the sheet is the same length whatever the luck, and never three running from one side", () => {
    for (let k = 1; k < 200; k++) {
        const luck = seeded(k);
        let n = 0;
        let gold = 0;
        for (const p of PARTS) {
            const sides: number[] = [];
            for (const pull of programme(p, luck)) for (const c of pull.clays) {
                if (c.gold) gold++;
                else n++;
                if (p !== "pairs") sides.push(c.from);
            }
            for (let i = 2; i < sides.length; i++) assert.ok(!(sides[i] === sides[i - 1] && sides[i] === sides[i - 2]), `${p}: ${sides}`);
        }
        assert.equal(n, CLAYS);
        assert.equal(gold, 3);
    }
});

test("sooner is worth more, and two with one shot more than two one after the other", () => {
    const c: Clay = { n: 0, id: 0, from: 1, gold: false, t: 0.2, taken: false };
    assert.equal(worth(c), 3);
    assert.equal(worth({ ...c, t: when(1) }), 2);
    assert.equal(worth({ ...c, t: when(1.6) }), 1);
    assert.ok(2 * worth({ ...c, t: when(1) }) + WORTH.two > 3 + 2, "waiting for them to cross pays");
    assert.ok(Math.abs(flown(when(1.3)) - 1.3) < 1e-9);
});

test("good hands get most of it, ordinary ones less, and a first evening is not a disaster", () => {
    const by = (slop: number) => median(Array.from({ length: 25 }, (_, i) => whole(i + 1, slop).points));
    const [good, usual, first] = [by(0), by(0.045), by(0.09)];
    assert.ok(good > 74 && good <= PERFECT, `${good}`);
    assert.ok(usual > 58 && usual < good - 3, `${usual}`);
    assert.ok(first > 42 && first < usual - 6, `${first}`);
});

test("the frame rate does not decide it", () => {
    const at = (dt: number) => median(Array.from({ length: 15 }, (_, i) => whole(i + 1, 0.02, dt).points));
    assert.ok(Math.abs(at(1 / 120) - at(1 / 240)) <= 5);
});

test("firing before there is anything up there brings down something else", () => {
    const s = new Shooter();
    const shots = part(new Range(programme("singles", seeded(3))), s, (r) => ({ way: 0, press: r.phase === "wait" }));
    assert.ok(shots.length && shots.every((e) => e.kind === "fall" && ["duck", "delivery"].includes(e.fall)));
    assert.equal(s.points, 0);
});

test("two presses on top of each other are both barrels; a moment apart they are two shots", () => {
    for (const [apart, falls] of [[GUN.both - 0.03, true], [GUN.gap + 0.03, false]] as const) {
        const s = new Shooter();
        let first = -1;
        let t = 0;
        const shots = part(new Range(programme("singles", seeded(5), 0.2)), s, (r, _s, dt) => {
            t += dt;
            if (r.phase !== "fly") return idle;
            if (first < 0) return (first = t), { way: 0, press: true };
            return { way: 0, press: t - dt < first + apart && t >= first + apart };
        });
        assert.equal(shots.some((e) => e.kind === "fall" && e.fall === "both"), falls);
        assert.equal(shots.filter((e) => e.kind === "miss").length, falls ? 1 : 2);
    }
});

test("miss three and the next is delivered; push at the end of the sky and the feet go round", () => {
    const s = new Shooter();
    const shots = part(new Range(programme("singles", seeded(9))), s, () => idle);
    assert.equal(shots.filter((e) => e.kind === "fall" && e.fall === "delivery").length, 1);
    const r = new Shooter();
    let at = 0;
    const range = new Range(programme("singles", seeded(9)));
    for (let t = 0; t < 6 && !r.fallen; t += 1 / 120) (r.step(1 / 120, range, { way: 1, press: false }), (at = t));
    assert.equal(r.fallen, "round");
    assert.ok(at > ROUND && at < ROUND + 1.2, `${at}`);
});

test("a gold one is gone for everybody once somebody has had it", () => {
    const range = new Range([{ hold: 0.1, clays: [{ from: 1, gold: true }] }]);
    const [a, b] = [new Shooter(), new Shooter()];
    for (let i = 0; i < 600 && range.phase !== "over"; i++) {
        for (const e of range.step(1 / 120)) if (e.kind === "throw") (a.thrown(e.clay), b.thrown(e.clay));
        const c = range.clays[0];
        const near = c && flying(c) && Math.abs(across(c)) < RING.reach * 0.5;
        a.step(1 / 120, range, { way: 0, press: !!near });
        b.step(1 / 120, range, { way: 0, press: !!near });
    }
    assert.equal(a.points, WORTH.gold);
    assert.equal(b.points, 0);
});

test("being late to hear about it does not cost anything", () => {
    for (const lag of [0, 0.05, 0.12]) {
        const s = new Shooter();
        const range = new Range([{ hold: 0.1, clays: [{ from: 1 }] }]);
        let hit: Shot | null = null;
        const was: number[] = [];
        for (let i = 0; i < 600 && !hit; i++) {
            for (const e of range.step(1 / 120)) if (e.kind === "throw") s.thrown(e.clay);
            const c = range.clays[0];
            was.push(s.x);
            // (what they are looking at is what it was like a moment ago)
            const press = !!c && c.t > lag && across(c, lag) <= was[Math.max(0, was.length - 1 - Math.round(lag * 120))] && s.since > 5;
            hit = s.step(1 / 120, range, { way: 0, press, lag }).find((e) => e.kind === "hit" || e.kind === "miss") ?? null;
        }
        assert.ok(hit?.kind === "hit" && Math.abs(hit.off) < 0.02, `${lag}: ${JSON.stringify(hit)}`);
    }
});
