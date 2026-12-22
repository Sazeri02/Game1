import assert from "node:assert/strict";
import { test } from "node:test";
import { Cap, Pace } from "../src/core/pace";

// The frame-pace governor against made-up machines: what it settles on when the time goes into
// filling the screen, into the simulation, or into waiting for a capped display.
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

for (const [name, frame, level] of machines) {
    test(`pace: ${name} settles on step ${level}`, () => {
        const pace = new Pace();
        for (let i = 0, t = 0; t < 40_000; i++) {
            const ms = frame(pace.scale, i);
            t += ms;
            pace.frame(ms);
        }
        assert.equal(pace.level, level);
    });
}

// A cap on every refresh rate people own: what comes out is the cap, or the screen if it is slower.
for (const [hz, fps, want] of [[60, 60, 60], [59.94, 60, 59.94], [144, 60, 60], [165, 60, 60], [120, 30, 30], [144, 120, 120], [90, 40, 40], [240, 60, 60], [60, 0, 60], [60, 120, 60]] as const) {
    test(`a cap of ${fps || "nothing"} on a ${hz} Hz screen draws ${want} a second`, () => {
        const cap = new Cap();
        let drawn = 0;
        // (refreshes never land exactly where they should)
        for (let i = 0; i < hz * 20; i++) if (cap.open(5000 + (i * 1000) / hz + (i % 3) * 0.3, fps)) drawn++;
        assert.ok(Math.abs(drawn / 20 - want) <= want * 0.02 + 0.1, `${drawn / 20} a second`);
    });
}

test("a cap starts again after a pause instead of racing to catch up", () => {
    const cap = new Cap();
    for (let i = 0; i < 60; i++) cap.open(i * (1000 / 144), 60);
    let drawn = 0;
    for (let i = 0; i < 144; i++) if (cap.open(20_000 + i * (1000 / 144), 60)) drawn++;
    assert.ok(drawn <= 61, `${drawn}`);
});
