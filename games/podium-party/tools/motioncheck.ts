// Bundle with the same Babylon source aliases as the game, then run without WebGL.
// npx esbuild tools/motioncheck.ts --bundle --platform=node --outfile=/tmp/pp-motioncheck.cjs && node /tmp/pp-motioncheck.cjs
import assert from "node:assert/strict";
import { Animator } from "../src/anim/animator";
import { CLIPS, type AnimParams, type ClipFn } from "../src/anim/clips";
import { strikeToe } from "../src/anim/locomotion";
import { Pose, PoseSolver } from "../src/anim/pose";
import { randomAppearance, rng } from "../src/characters/appearance";
import { buildChibi } from "../src/characters/chibiFactory";
import { J, JOINT_NAMES } from "../src/characters/rig";
import { sculptShoe } from "../src/characters/sculpt/body";
import { Vector3 } from "../src/engine/babylon";
import { StrideRunner } from "../src/events/stride";
import { crossing, DIP_LEN, strokeGrade, STROKE_PERIOD } from "../src/events/timing";

const near = (a: number, b: number, eps: number, label: string) =>
    assert.ok(Math.abs(a - b) <= eps, `${label}: expected ${b} ± ${eps}, got ${a}`);

function checkJudging(): void {
    for (const fps of [24, 30, 60, 120, 144]) {
        const dt = 1 / fps;
        const runner = new StrideRunner();
        runner.begin();
        const press = { left: true, right: false, lean: false };
        runner.update(dt, press);
        const steps = runner.steps;
        for (let i = 0; i < fps; i++) {
            assert.deepEqual(runner.update(dt, press, { airborne: true }), []);
        }
        assert.equal(runner.steps, steps);
        runner.land();
        assert.equal(runner.nextBeat(), Math.floor(runner.steps) + 1);
        runner.speed = 11;
        runner.steps = runner.nextBeat() + 0.53;
        const skipped = runner.update(0, { ...press, left: false, right: true });
        assert.ok(skipped[0].kind === "plant" && skipped[0].grade === "miss");
        assert.equal(runner.misses, 1);
        const times: number[] = [];
        // A 45 ms dip beats a rival who would otherwise finish 32 ms ahead.
        for (const [distance, dip] of [[2.38, 0], [2.7, DIP_LEN]]) {
            for (let t = 0; t < 0.4; t += dt) {
                const hit = crossing(distance - t * 10, 10, dt, Math.max(0, dip - t));
                if (hit) {
                    times.push(t + hit.offset);
                    break;
                }
            }
        }
        near(times[0], 0.238, 1e-7, "normal crossing");
        near(times[1], 0.225, 1e-7, "chest crossing");
        assert.ok(times[1] < times[0]);
    }
    assert.equal(crossing(0.03, 10, 0), null);
    near(crossing(0.03, 10, 1 / 60, DIP_LEN)!.offset, 0, 1e-8, "no retroactive dip");
    assert.ok(strokeGrade(STROKE_PERIOD, false, 1) > 1);
    assert.ok(strokeGrade(STROKE_PERIOD, true, 1) < 0.3);
    assert.ok(strokeGrade(0.36, false, 1) < 1 && strokeGrade(0.36, false, 1.4) > 1);
    for (const scale of [1, 1.4]) {
        const r = new StrideRunner();
        r.window = scale;
        r.steps = 1 + r.cadence * 0.08;
        const tap = r.update(0, { left: true, right: false, lean: false })[0];
        assert.ok(tap.kind === "plant" && tap.grade === (scale > 1 ? "perfect" : "good"));
    }
}

function checkBody(height: number, build: number): void {
    const look = randomAppearance(rng(53), { top: "#e47f39", shorts: "#372439", accent: "#fcf2d7" });
    const built = buildChibi({ ...look, height, build });
    const rest = JOINT_NAMES.map((name) => built.joints[name].position);
    const dims = {
        ...built.dims,
        hipX: rest[J.thighL].x,
        armLength: rest[J.elbowL].length() + rest[J.handL].length() + 0.06,
        shoulderY: rest[J.hips].y + rest[J.spine].y + rest[J.chest].y + rest[J.shoulderL].y,
    };
    const solver = new PoseSolver(rest);
    const pose = new Pose();
    const v = new Vector3();
    const vertices = sculptShoe(0.92 + 0.22 * build).positions;
    const shoe = (joint: number) => {
        let bottom = Infinity;
        let toe = -Infinity;
        for (let i = 0; i < vertices.length; i += 3) {
            v.set(vertices[i], vertices[i + 1], vertices[i + 2]);
            v.applyRotationQuaternionToRef(solver.world[joint], v);
            bottom = Math.min(bottom, v.y);
            toe = Math.max(toe, v.z);
        }
        return { bottom: bottom + solver.worldPos[joint].y, toe: toe + solver.worldPos[joint].z };
    };
    const p: AnimParams = { phase: 0, speed: 1, amount: 1, side: 1, aux: 0 };
    const sample = (fn: ClipFn, time = 0) => {
        fn(pose.reset(), time, p, dims);
        solver.solve(pose);
    };
    for (const clip of Object.values(CLIPS)) {
        for (let i = 0; i <= 24; i++) {
            p.amount = p.phase = i / 24;
            sample(clip.fn, i / 12);
            for (const q of solver.world) near(q.lengthSquared(), 1, 1e-5, "unit rotation");
        }
    }
    for (const [stride, speed] of [[1.8, 0.2], [4.1, 0.84], [6.36, 1]]) {
        p.strideDistance = stride;
        p.speed = speed;
        for (const [phase, joint] of [[0, J.footL], [0.5, J.footR]]) {
            for (let step = 0; step <= 4; step++) {
                const advanced = step * 0.02;
                p.phase = phase + advanced / stride;
                sample(CLIPS.run.fn);
                const foot = shoe(joint);
                near(foot.toe + advanced, strikeToe(dims.legLength), 0.009, "stationary strike");
                near(foot.bottom, 0, 0.005, "spike contact");
            }
        }
    }
    for (const side of [1, -1]) {
        p.side = side;
        p.amount = 0.42;
        sample(CLIPS.hurdle.fn);
        const lead = shoe(side === 1 ? J.footL : J.footR);
        assert.ok(lead.bottom + 0.43 > 0.78, "lead heel clears the barrier on a skim");
    }
    const animator = new Animator(dims);
    animator.play("blocks", { fade: 0 });
    for (const amount of [0, 0.5, 1, 1.12]) {
        animator.params.amount = amount;
        solver.solve(animator.update(0));
        near(solver.worldPos[J.handL].y, 0.081, 0.019, "wrist on the line");
    }
    const start = solver.worldPos[J.hips].clone();
    animator.params.amount = 0;
    animator.play("run");
    solver.solve(animator.update(0));
    near(Vector3.Distance(start, solver.worldPos[J.hips]), 0, 1e-5, "outgoing pose held");
}

checkJudging();
for (const [height, build] of [[0.92, 0], [1, 0.5], [1.08, 1]]) checkBody(height, build);
console.log("Motion and judging checks passed at five frame rates and three body sizes.");
