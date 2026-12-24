import assert from "node:assert/strict";
import { test } from "node:test";
import { StrideRunner, WINDOW } from "../src/events/stride";
import { seeded } from "./helpers";

/** 100 m under a player: the time, and the runner afterwards. */
function sprint(player: (r: StrideRunner, t: number) => { left: boolean; right: boolean; lean: boolean }, window = 1, dt = 1 / 60) {
    const r = new StrideRunner(11.9);
    r.window = window;
    let dist = 0;
    let t = 0;
    while (dist < 100 && t < 40) {
        r.update(dt, player(r, t));
        dist += r.speed * dt;
        t += dt;
    }
    return { t, r };
}

/** Taps on the beat with an error of up to `sd` seconds, standing up at a sensible speed. */
function onBeat(sd: number) {
    let side: "left" | "right" = "left";
    let beat = -1;
    let off = 0;
    let stood = false;
    return (r: StrideRunner) => {
        const next = r.nextBeat();
        if (beat !== next) {
            beat = next;
            off = (Math.random() + Math.random() + Math.random() - 1.5) * 2 * sd;
        }
        let left = false;
        let right = false;
        if (r.steps + r.cadence / 60 >= next + off * r.cadence) {
            left = side === "left";
            right = !left;
            side = left ? "right" : "left";
            beat = -1;
        }
        stood ||= r.speed >= 7.3;
        return { left, right, lean: !stood };
    };
}

function mash(hz: number) {
    let n = 0;
    return (_r: StrideRunner, t: number) => {
        const tap = t * hz >= n;
        const left = tap && n % 2 === 0;
        if (tap) n++;
        return { left, right: tap && !left, lean: false };
    };
}

test("a player on the beat runs the 100 m in about ten seconds", () => {
    const { t, r } = seeded(1, () => sprint(onBeat(0.02)));
    assert.ok(t > 9.3 && t < 10.4, `ran ${t.toFixed(2)}`);
    assert.equal(r.tumbles, 0);
    assert.ok(r.bestStreak >= 20, `best streak ${r.bestStreak}`);
});

test("three strides fit between the hurdles at any speed a person runs them", () => {
    // from a landing 1.5 m past one barrier to the take-off spot 2 m before the next
    const gap = 9.14 - 3.5;
    for (const speed of [6.5, 8, 9, 10, 10.6]) {
        const r = new StrideRunner(10, false, 0.7);
        r.speed = speed;
        r.steps = 7;
        r.land(gap - 0.45);
        const from = Math.floor(r.steps);
        const down = Math.floor(r.steps + (gap / speed) * r.cadence) - from;
        assert.equal(down, 3, `${down} feet down at ${speed} m/s`);
    }
});

test("mashing never beats rhythm, and faster mashing is worse", () => {
    const beat = seeded(1, () => sprint(onBeat(0.02))).t;
    const times = [8, 10, 12, 15].map((hz) => sprint(mash(hz)).t);
    assert.ok(times[0] - beat > 2.5, `8 taps a second ran ${times[0].toFixed(2)} against ${beat.toFixed(2)}`);
    assert.ok(times[2] - beat > 5, `12 taps a second ran ${times[2].toFixed(2)} against ${beat.toFixed(2)}`);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], times.map((t) => t.toFixed(2)).join(" < "));
});

test("sloppier timing is slower, and nobody is punished off a cliff", () => {
    const at = (sd: number) => {
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += seeded(100 + i, () => sprint(onBeat(sd))).t;
        return sum / 12;
    };
    const [sharp, fair, loose] = [at(0.015), at(0.05), at(0.09)];
    assert.ok(sharp < fair && fair < loose, `${sharp.toFixed(2)} ${fair.toFixed(2)} ${loose.toFixed(2)}`);
    assert.ok(loose < 14.5, `a loose runner still finishes in ${loose.toFixed(2)}`);
});

test("each tap is graded by its distance from the foot strike", () => {
    const grade = (err: number) => {
        const r = new StrideRunner(11.9);
        r.speed = 11;
        r.steps = 1 + err * r.cadence;
        // no time passes, so the grade is the error alone
        const e = r.update(0, { left: true, right: false, lean: false }).find((x) => x.kind === "plant");
        return e && e.kind === "plant" ? e.grade : "none";
    };
    assert.equal(grade(0), "perfect");
    assert.equal(grade(WINDOW.perfect - 0.005), "perfect");
    assert.equal(grade(-(WINDOW.perfect - 0.005)), "perfect");
    assert.equal(grade(WINDOW.perfect + 0.005), "good");
    assert.equal(grade(WINDOW.good + 0.005), "late");
    assert.equal(grade(-(WINDOW.good + 0.005)), "early");
});

test("the timing windows are the published ones", () => {
    assert.deepEqual({ ...WINDOW }, { perfect: 0.06, good: 0.11, outer: 0.17 });
});

test("the same foot twice is a double, and holding the lean too long is a fall", () => {
    const r = new StrideRunner(11.9);
    r.begin();
    r.update(0.02, { left: true, right: false, lean: false });
    r.steps = 2;
    const again = r.update(0, { left: true, right: false, lean: false });
    assert.ok(again.some((e) => e.kind === "plant" && e.grade === "double"));

    const lean = seeded(3, () => sprint(((p) => (x: StrideRunner) => ({ ...p(x), lean: true }))(onBeat(0.015))));
    assert.ok(lean.r.tumbles >= 1, "a runner who never stands up falls over");
});

test("a wider window turns the same taps into better grades", () => {
    const perfects = (window: number) => seeded(9, () => sprint(onBeat(0.08), window)).r.perfects;
    assert.ok(perfects(1.5) > perfects(1), `${perfects(1.5)} against ${perfects(1)}`);
});

test("kinder windows help an unsteady hand, and still give a masher nothing", () => {
    const loose = (w: number) => {
        let sum = 0;
        for (let i = 0; i < 12; i++) sum += seeded(200 + i, () => sprint(onBeat(0.09), w)).t;
        return sum / 12;
    };
    const times = [1, 1.3, 1.65, 2.1].map(loose);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] < times[i - 1], times.map((t) => t.toFixed(2)).join(" > "));
    const beat = seeded(1, () => sprint(onBeat(0.02), 2.1)).t;
    for (const hz of [8, 10, 12, 15]) {
        const t = sprint(mash(hz), 2.1).t;
        assert.ok(t - beat > 1.5, `${hz} taps a second ran ${t.toFixed(2)} against ${beat.toFixed(2)} on the beat, at the kindest setting`);
    }
});

test("a late picture costs nothing once the game knows about it", () => {
    // taps on the beat they can see, on a screen 90 ms behind
    const late = (lag: number, known: boolean) => {
        const r = new StrideRunner(11.9);
        r.lag = known ? lag : 0;
        let dist = 0;
        let t = 0;
        let done = 0;
        let side = false;
        while (dist < 100 && t < 40) {
            const seen = r.steps - lag * r.cadence;
            const tap = seen >= done + 1;
            if (tap) {
                done = Math.floor(seen);
                side = !side;
            }
            r.update(1 / 60, { left: tap && side, right: tap && !side, lean: r.speed < 7.3 && t < 4 });
            dist += r.speed / 60;
            t += 1 / 60;
        }
        return t;
    };
    const onTime = late(0, true);
    assert.ok(late(0.09, true) - onTime < 0.35, `${late(0.09, true).toFixed(2)} allowing for it, ${onTime.toFixed(2)} on time`);
    assert.ok(late(0.09, false) - onTime > 0.6, `${late(0.09, false).toFixed(2)} without allowing for it`);
});
