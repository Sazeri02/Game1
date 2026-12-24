import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOOPERS } from "../src/game/bloopers";
import { LIST, NOTES } from "../src/game/notes";
import { EVENT_INFOS, EVENT_ORDER } from "../src/game/types";
import { PICTOGRAMS } from "../src/ui/icons";
import { cutOf } from "../src/ui/posters";

// What an event has to bring with it before it goes on the programme. How it plays is looked at by the
// harnesses (partycheck, handscheck, bloopercheck); this is the list of parts.

test("each event is explained in one short sentence, with its buttons beside it", () => {
    for (const id of EVENT_ORDER) {
        const { tagline, idea, controls, record } = EVENT_INFOS[id];
        assert.ok(tagline.length > 10 && tagline.length <= 90, `${id}: "${tagline}"`);
        assert.ok(idea.length > 10 && idea.length <= 90, `${id}: "${idea}"`);
        assert.ok(controls.length >= 1 && controls.length <= 4 && controls.every((c) => c.keys.length && c.text), id);
        assert.ok(record > 0, id);
    }
});

test("each event goes wrong in at least three ways, each with its own name, noise and things to say", () => {
    const names = new Set<string>();
    for (const id of EVENT_ORDER) {
        const mine = Object.values(BLOOPERS).filter((b) => b.event === id);
        assert.ok(mine.length >= 3, `${id} has ${mine.length}`);
        for (const b of mine) {
            assert.ok(b.noise && b.what && b.lines.length >= 2, `${id}: ${b.name}`);
            assert.ok(!names.has(b.name), `${b.name} twice`);
            names.add(b.name);
        }
    }
});

test("each event has a print and a pictogram of its own, and six things to aim for", () => {
    const [prints, signs] = [new Set<string>(), new Set<string>()];
    for (const id of EVENT_ORDER) {
        assert.ok(cutOf(id).length > 100 && PICTOGRAMS[id].length > 60, id);
        prints.add(cutOf(id));
        signs.add(PICTOGRAMS[id]);
        assert.equal(NOTES[id].length + LIST[id].length, 6, id);
    }
    assert.equal(prints.size, EVENT_ORDER.length);
    assert.equal(signs.size, EVENT_ORDER.length);
});
