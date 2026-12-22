import assert from "node:assert/strict";
import { test } from "node:test";
import { FILM } from "../desktop/films.mjs";
import { withLength } from "../src/game/webm";

const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
/** The start of a WebM as a browser writes one: a segment of no stated size, and an Info with a scale and two names. */
const info = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40, 0x4d, 0x80, 0x82, 0x50, 0x50, 0x57, 0x41, 0x82, 0x50, 0x50];
const film = (head: number[], size = [0x80 | head.length]) => new Blob([new Uint8Array([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x15, 0x49, 0xa9, 0x66, ...size, ...head, 0x16, 0x54, 0xae, 0x6b, 0x80, 1, 2, 3])], { type: "video/webm" });

test("a WebM is told how long it is, and nothing else about it changes", async () => {
    const before = film(info);
    const after = await withLength(before, 12.5);
    const b = await bytes(after);
    assert.equal(after.type, "video/webm");
    assert.deepEqual(b.slice(0, 16), (await bytes(before)).slice(0, 16));
    assert.deepEqual(b.slice(16, 24), [0x01, 0, 0, 0, 0, 0, 0, info.length + 11]);
    assert.deepEqual(b.slice(24, 24 + info.length), info);
    const at = 24 + info.length;
    assert.deepEqual(b.slice(at, at + 3), [0x44, 0x89, 0x88]);
    assert.equal(new DataView(new Uint8Array(b).buffer).getFloat64(at + 3), 12500);
    assert.deepEqual(b.slice(at + 11), [0x16, 0x54, 0xae, 0x6b, 0x80, 1, 2, 3]);
});

test("a size written in eight bytes is read as well as one written in one", async () => {
    const long = await bytes(await withLength(film(info, [0x01, 0, 0, 0, 0, 0, 0, info.length]), 1));
    assert.deepEqual(long, await bytes(await withLength(film(info), 1)));
});

test("a file it does not understand, or that already knows, is left as it was", async () => {
    const knows = film([...info, 0x44, 0x89, 0x84, 0, 0, 0, 0]);
    for (const b of [new Blob(["not a film"]), knows]) assert.deepEqual(await bytes(await withLength(b, 3)), await bytes(b));
});

test("the desktop files only what has a film's name", () => {
    for (const yes of ["Podium Party Long Jump 2026-12-22 12.35.33.mp4", "Podium Party 4100m Relay 2026-01-02 03.04.05.webm"]) assert.ok(FILM.test(yes), yes);
    for (const no of ["Podium Party ../../x 2026-12-22 12.35.33.mp4", "Podium Party a\\b 2026-12-22 12.35.33.mp4", "Podium Party Long Jump 2026-12-22 12.35.33.exe", "podium-party-save.json"]) assert.ok(!FILM.test(no), no);
});
