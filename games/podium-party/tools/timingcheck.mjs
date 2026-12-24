// The same presses give the same result whatever the screen does.
//   node tools/timingcheck.mjs [eventId,...]
// Somebody plays each event once and their presses are written down to the millisecond. Then the same
// presses arrive as key events, on the clock a browser stamps them with, while the frames come 30, 60,
// 120 and 144 times a second, and unevenly. Every mark must match to the last digit.
import { launch, open, scorer } from "./lib/harness.mjs";
import { scriptedPlayer } from "./lib/player.mjs";

const only = process.argv[2]?.split(",");
const { check, done } = scorer();
const browser = await launch();
const { page, errors } = await open({ browser, query: "manual=1&quality=low" });
await page.evaluate(scriptedPlayer);

await page.evaluate(() => {
    const g = window.__game;
    const KEYS = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", action: "Space" };
    const channel = new MessageChannel();
    let go = null;
    channel.port1.onmessage = () => go();
    const breath = () => new Promise((r) => ((go = r), channel.port2.postMessage(0)));

    /** Everything about a result that a player could see, and more digits of it than they would. */
    const sheet = (out, event) => JSON.stringify({
        rows: out?.rows?.map((r) => [r.competitor.name, r.value, r.note, r.rank]),
        stats: event.stats,
        crowd: g.hype._seats.map((s) => s.value),
    });

    // everybody starts from the same save: a personal best from the last run is a different start
    const fresh = JSON.stringify(g.save.data);
    const begin = async (id) => {
        Object.assign(g.save.data, JSON.parse(fresh));
        g.save.data.settings.replays = window.__replays;
        g.hype.reset();
        let out;
        const before = g._event;
        const ended = g.runEvent(id, [g.playerCompetitor(), ...g.makeOpponents(7, 11)], { luck: 4242, time: "day", rain: false }).then((o) => (out = o ?? "none"));
        while (!g._event || g._event === before) await new Promise((r) => setTimeout(r, 5));
        const event = g._event;
        return { event, ended, over: () => out };
    };

    /** A key event as the browser would have stamped it. */
    const strike = ({ a, down }, ms) => {
        const e = new KeyboardEvent(down ? "keydown" : "keyup", { code: KEYS[a], bubbles: true });
        Object.defineProperty(e, "timeStamp", { value: ms });
        window.dispatchEvent(e);
    };

    /**
     * Plays an event through, everything a real frame does but the drawing. `next` deals out the length
     * of each frame (seconds) and `tape` holds the presses, in order; it may still be being written.
     */
    const play = async (run, tape, next) => {
        g._ticker.owed = 0;
        // the clock on the wall, in ms: it only has to be the one the presses are stamped with
        const zero = 1e6;
        let wall = zero;
        let k = 0;
        let frames = 0;
        for (let t = 0; !run.over(); frames++) {
            const dt = next();
            if ((t += dt) > 420) throw new Error("it never ended");
            wall += dt * 1000;
            tape.sort((a, b) => a.at - b.at);
            for (; k < tape.length && zero + tape[k].at * 1000 <= wall; k++) strike(tape[k], zero + tape[k].at * 1000);
            await g._run(dt, wall);
            g._glide.back();
            if (frames % 4 === 0) await breath();
        }
        await run.ended;
        return { sheet: sheet(run.over(), run.event), frames };
    };

    window.__record = async (id) => {
        const run = await begin(id);
        const tape = [];
        window.__player.start((a, down, at) => tape.push({ a, down, at }));
        try {
            return { ...(await play(run, tape, () => 1 / 120)), tape };
        } finally {
            window.__player.stop();
        }
    };

    window.__replay = async (id, tape, rhythm) => {
        const rnd = ((s) => () => (((s = (s * 1103515245 + 12345) & 0x7fffffff) >> 8) & 0xffff) / 0xffff)(99);
        const next = { even: () => 1 / rhythm.fps, rough: () => (rnd() < 0.04 ? 0.05 + rnd() * 0.05 : 0.011 + rnd() * 0.013) }[rhythm.kind];
        return play(await begin(id), tape, next);
    };
});

const RATES = [
    { name: "30 frames a second", kind: "even", fps: 30 },
    { name: "60", kind: "even", fps: 60 },
    { name: "120", kind: "even", fps: 120 },
    { name: "144", kind: "even", fps: 144 },
    { name: "an uneven 60 with hitches", kind: "rough" },
];

const ids = (await page.evaluate(() => window.__game.eventIds())).filter((id) => !only || only.includes(id));
for (const id of ids) {
    // (one of them with its replays, which are part of the show)
    await page.evaluate((on) => (window.__replays = on), id === "longJump");
    const played = await page.evaluate((id) => window.__record(id), id);
    const { rows } = JSON.parse(played.sheet);
    const me = rows?.find(([name]) => name === "Player One");
    check(!!me && Number.isFinite(me[1]), `${id}: somebody plays it, ${played.tape.filter((t) => t.down).length} presses: ${me?.[1]?.toFixed?.(2)} (${me?.[2]}), place ${me?.[3]}`);
    for (const rate of RATES) {
        const got = await page.evaluate(([id, tape, rate]) => window.__replay(id, tape, rate), [id, played.tape, rate]);
        const same = got.sheet === played.sheet;
        check(same, `${id}: the same at ${rate.name} (${got.frames} frames)`);
        if (!same) console.log(`         ${played.sheet.slice(0, 700)}\n         ${got.sheet.slice(0, 700)}`);
    }
}
check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
await done(browser);
