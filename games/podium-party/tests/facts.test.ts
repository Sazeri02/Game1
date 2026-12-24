// What the game tells players has to be true: the schedule it shows, the marks it calls real, the
// sums the booth quotes. Each of these was wrong once.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { EVENT_INFOS, EVENT_ORDER } from "../src/game/types";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(`${dir}/${f}`).isDirectory() ? files(`${dir}/${f}`) : /\.(ts|css|svg)$/.test(f) ? [`${dir}/${f}`] : []));
const source = files("src").map((f) => ({ f, text: readFileSync(f, "utf8") }));
const everywhere = source.map((s) => s.text).join("\n");

test("only marks people have really set are called real", () => {
    const seeds = Object.fromEntries(EVENT_ORDER.map((id) => [id, EVENT_INFOS[id].seed]));
    assert.equal(seeds.dive, "house", "nobody has dived three dives for this game's 285.00");
    assert.equal(seeds.archery, "perfect");
    assert.equal(EVENT_INFOS.archery.record, 6 * 10, "six arrows, ten each");
    assert.equal(seeds.trampoline, "house", "the judges here have never been anywhere else");
    assert.equal(seeds.clays, "house", "and nobody else throws them quite like this");
    for (const id of EVENT_ORDER.filter((id) => !["dive", "archery", "trampoline", "clays"].includes(id))) assert.equal(seeds[id], "world", id);
    assert.deepEqual(Object.fromEntries(EVENT_ORDER.filter((id) => seeds[id] === "world").map((id) => [id, EVENT_INFOS[id].record])), { sprint: 9.58, hurdles: 12.8, longJump: 8.95, javelin: 98.48, hammer: 86.74, poleVault: 6.31, highJump: 2.45, weightlifting: 225, swim: 19.9, relay: 36.84 });
});

test("the booth has the distances right", () => {
    const booth = readFileSync("src/game/commentary.ts", "utf8");
    assert.doesNotMatch(booth, /one length/i, "fifty metres here is two lengths of a 25 m course");
    assert.match(booth, /Two lengths/);
    assert.doesNotMatch(booth, /\b91\b|ninety-one/i, "110 m hurdles are 1.067 m");
    assert.doesNotMatch(readFileSync("src/game/warmup.ts", "utf8"), /pool is still 50/i);
});

test("no governing body, broadcaster, brand or real athlete is named anywhere", () => {
    const names = /olympi|\bioc\b|paralymp|world athletics|world aquatics|\bfina\b|nbc|eurosport|\bbbc\b|\bnike\b|adidas|\bpuma\b|speedo|\bbolt\b|duplantis|\bphelps\b/i;
    for (const { f, text } of source) {
        const hit = names.exec(text);
        assert.equal(hit, null, `${f}: "${hit?.[0]}"`);
    }
});

test("How to Play says SHOWTIME is called, not given", () => {
    assert.match(everywhere, /SHOWTIME is yours to call/);
    assert.match(everywhere, /head to head/i);
});
