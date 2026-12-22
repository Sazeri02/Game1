import assert from "node:assert/strict";
import { test } from "node:test";
import { PARTY_PIECE_IDS } from "../src/anim/partyPieces";
import { ACCESSORIES, FREE_ACCESSORIES } from "../src/characters/appearance";
import { FOOTWEAR, VESTS } from "../src/characters/wardrobe";
import { REQUESTS } from "../src/core/band";
import { BROADCASTS } from "../src/engine/look";
import { BLOOPER_IDS } from "../src/game/bloopers";
import { STORIES } from "../src/game/commentary";
import { TOTAL_STARS } from "../src/game/notes";
import { RIVALS } from "../src/game/rivals";
import { UNLOCKS, WAYS, got, progress, type Kind, type Track } from "../src/game/unlocks";
import { HANDOUTS } from "../src/world/crowd";

const nobody = { notes: {}, ticks: {}, career: { events: 0, parties: 0 }, bloopers: [], seasons: { weeks: 0, finished: [0, 0, 0, 0], won: [0, 0, 0, 0], best: 0, parcels: [] }, circuit: { completed: 0 } } as unknown as Parameters<typeof progress>[0];

test("there are about forty, each once, and each climbs its own track", () => {
    assert.ok(UNLOCKS.length >= 40, String(UNLOCKS.length));
    assert.equal(new Set(UNLOCKS.map((u) => u.id)).size, UNLOCKS.length);
    for (const track of Object.keys(WAYS) as Track[]) {
        const at = UNLOCKS.filter((u) => u.track === track).map((u) => u.need);
        assert.ok(at.length, track);
        assert.deepEqual(at, [...at].sort((a, b) => a - b), track);
    }
});

test("all of them can be had", () => {
    const most: Partial<Record<Track, number>> = { stars: TOTAL_STARS, bloopers: BLOOPER_IDS.length, parcel: 1 };
    for (const u of UNLOCKS) assert.ok(u.need <= (most[u.track] ?? 100), u.id);
    assert.deepEqual(UNLOCKS.filter((u) => u.from).map((u) => u.from).sort(), RIVALS.map((r) => r.id).sort());
});

test("nobody starts with any", () => {
    for (const u of UNLOCKS) assert.equal(got(nobody, u), false, u.id);
});

test("what is promised is there to be worn, seen or heard, and nothing locked has no way in", () => {
    const made: Partial<Record<Kind, readonly string[]>> = {
        kit: VESTS, accessory: ACCESSORIES.filter((a) => !FREE_ACCESSORIES.includes(a)), celebration: PARTY_PIECE_IDS, look: BROADCASTS, song: REQUESTS, crowd: HANDOUTS, booth: Object.keys(STORIES),
    };
    for (const [kind, ids] of Object.entries(made)) assert.deepEqual(UNLOCKS.filter((u) => u.kind === kind).map((u) => u.id).sort(), [...ids].sort(), kind);
    const shoes = UNLOCKS.filter((u) => u.kind === "shoes").map((u) => u.id);
    for (const f of FOOTWEAR) assert.ok(shoes.includes(f), f);
});
