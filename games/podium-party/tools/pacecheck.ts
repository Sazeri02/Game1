// The frame-pace governor (src/core/pace.ts) against made-up machines: what it settles on when the
// time goes into filling the screen, into the simulation, or into waiting for a capped display.
//   npx tsx tools/pacecheck.ts
import { Pace } from "../src/core/pace";

const vsync = (ms: number) => Math.max(1, Math.ceil(ms / 16.67)) * 16.67;
const machines: [name: string, frame: (scale: number, i: number) => number, level: number][] = [
    ["a steady 60", () => 16.7, 0],
    ["a steady 120", () => 8.3, 0],
    ["60 with hitches", (_, i) => (i % 90 ? 16.7 : 180), 0],
    ["60, loading now and then", (_, i) => (i % 200 ? 16.7 : 400), 0],
    ["a display held at 30", () => 33.3, 0],
    ["a slow processor", () => 28, 0],
    ["a slightly slow GPU", (s) => 4 + 20 * s * s, 1],
    ["the same one on vsync", (s) => vsync(4 + 20 * s * s), 2],
    ["a slow GPU", (s) => 4 + 41 * s * s, 3],
    ["no GPU at all", (s) => 100 + 800 * s * s, 3],
];

let failed = false;
for (const [name, frame, level] of machines) {
    const pace = new Pace();
    for (let i = 0, t = 0; t < 40_000; i++) {
        const ms = frame(pace.scale, i);
        t += ms;
        pace.frame(ms);
    }
    const ok = pace.level === level;
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: step ${pace.level}${ok ? "" : `, expected ${level}`}`);
}
if (failed) process.exitCode = 1;
