// Balance check for the stride model: node --import tsx tools/simulate-stride.ts
import { StrideRunner } from "../src/events/stride";

type Player = (r: StrideRunner, t: number, dt: number) => { left: boolean; right: boolean; lean: boolean };

function run(name: string, mk: () => Player, bot = false, runs = 40): void {
    const times: number[] = [];
    const tops: number[] = [];
    const tumbles: number[] = [];
    const perf: number[] = [];
    for (let k = 0; k < runs; k++) {
        const r = new StrideRunner(11.6, bot);
        const p = mk();
        let dist = 0;
        let t = 0;
        const dt = 1 / 60;
        let top = 0;
        while (dist < 100 && t < 30) {
            const inp = p(r, t, dt);
            r.update(dt, inp);
            dist += r.speed * dt;
            top = Math.max(top, r.speed);
            t += dt;
        }
        times.push(t + 0.15);
        tops.push(top);
        tumbles.push(r.tumbles);
        perf.push(r.perfects / Math.max(1, r.perfects + r.goods + r.misses));
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    console.log(`${name.padEnd(28)} time ${avg(times).toFixed(2)} (min ${Math.min(...times).toFixed(2)} max ${Math.max(...times).toFixed(2)})  top ${avg(tops).toFixed(2)}  tumbles ${avg(tumbles).toFixed(2)}  perfect% ${(avg(perf) * 100).toFixed(0)}`);
}

// a human tapping on the beat with timing noise sd (seconds), standing up at `standAt` m/s
function onBeat(sd: number, standAt = 7.3, leanUntil = 99): () => Player {
    return () => {
        let side: "left" | "right" = "left";
        let forBeat = -1;
        let off = 0;
        let stood = false;
        const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
        return (r, t) => {
            let left = false;
            let right = false;
            const next = r.nextBeat();
            if (forBeat !== next) {
                forBeat = next;
                off = gauss() * sd;
            }
            if (r.steps >= next + off * r.cadence) {
                if (side === "left") left = true;
                else right = true;
                side = side === "left" ? "right" : "left";
                forBeat = -1;
            }
            if (!stood && (r.speed >= standAt || t > leanUntil)) stood = true;
            return { left, right, lean: !stood };
        };
    };
}

// pure masher: alternates as fast as it can, ignoring the beat
function masher(hz: number): () => Player {
    return () => {
        let acc = 0;
        let side: "left" | "right" = "left";
        return (_r, _t, dt) => {
            acc += dt * hz;
            let left = false;
            let right = false;
            if (acc >= 1) {
                acc -= 1;
                if (side === "left") left = true;
                else right = true;
                side = side === "left" ? "right" : "left";
            }
            return { left, right, lean: false };
        };
    };
}

run("bot (expert, leans)", () => () => ({ left: false, right: false, lean: false }), true);
run("on beat sd 25ms, stands 7.3", onBeat(0.025));
run("on beat sd 45ms, stands 7.3", onBeat(0.045));
run("on beat sd 70ms, stands 7.3", onBeat(0.07));
run("on beat sd 100ms", onBeat(0.1));
run("on beat sd 25ms, never leans", onBeat(0.025, 0, 0));
run("on beat sd 25ms, leans 4s", onBeat(0.025, 99, 4));
run("mash 8 Hz", masher(8));
run("mash 12 Hz", masher(12));
run("mash 5 Hz", masher(5));
run("mash 3 Hz", masher(3));
run("nobody taps", () => () => ({ left: false, right: false, lean: false }));
