// A sheet of pictures of one event, for somebody who has not played it: the card, the deciding moments, what
// it says about them, three ways it goes wrong, the replay, the end, four players, and the rain.
//   node tools/eventsheet.mjs highJump,trampoline,weightlifting,clays [--out docs/steam/events] [--quality high]
// Every one is the game as it is played (1280 x 800), by the test hands: nothing is posed for it.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { gamedata } from "./lib/gamedata.mjs";
import { launch, open } from "./lib/harness.mjs";
import { scriptedPlayer } from "./lib/player.mjs";

const opt = (name, def) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : def);
const ids = (process.argv[2]?.startsWith("--") ? null : process.argv[2])?.split(",") ?? ["highJump", "trampoline", "weightlifting", "clays"];
const out = resolve(opt("out", "docs/steam/events"));
const quality = opt("quality", "high");
mkdirSync(out, { recursive: true });
const { EVENT_INFOS, BLOOPERS } = await gamedata("game/types", "game/bloopers");

// `e` is the event, `j` whoever is playing it, `g` the game. A picture is taken `later` seconds after its moment.
const RECAP = "g.replay.playing&&(window.__inReplay=(window.__inReplay??0)+1)>";
const WENT = (id, later = 0.35) => ({ wrong: id, shots: [{ say: null, when: `g.save.data.bloopers.includes("${id}")`, later }] });
const SHEETS = {
    highJump: [
        { shots: [{ say: "The card", when: "!!document.querySelector('.intro-card')", later: 0.8 }, { say: "Name your height", when: "e.naming", later: 0.9 }, { say: "Round the bend", when: "j.c.isPlayer&&j.phase==='run'", later: 2.5 }, { say: "The arch", when: "j.c.isPlayer&&j.phase==='fly'", later: 0.62 }, { say: "By how much", when: "j.c.isPlayer&&j.phase==='land'", later: 0.7 }, { say: "The replay", when: `${RECAP}45` }] },
        WENT("limbo", 0.6), WENT("goingDown", 0.6), WENT("tooSoon", 0.6), WENT("banana", 0.6),
        { players: 4, shots: [{ say: "Four players", when: "e.naming", later: 1 }] },
        { rain: true, time: "dusk", shots: [{ say: "In the rain", when: "j.c.isPlayer&&j.phase==='run'", later: 1.6 }] },
    ],
    trampoline: [
        { shots: [{ say: "The card", when: "!!document.querySelector('.intro-card')", later: 0.8 }, { say: "Going round", when: "e._phase==='go'&&j.b.n>2&&j.home<0", later: 0.5 }, { say: "On the cross, or not", when: "e._phase==='go'&&j.b.landings.length>3", later: 0.12 }, { say: "The replay", when: `${RECAP}60` }, { say: "The scores", when: "e._phase==='post'&&!g.replay.playing&&!!document.querySelector('.mark-plate, .mark')", later: 0.6 }] },
        WENT("tumbleDryer"), WENT("headFirst"), WENT("mindTheGap"), WENT("nextDoor"),
        { players: 4, shots: [{ say: "Four players", when: "e._phase==='go'&&j.b.n>2&&j.home<0", later: 0.45 }] },
        { rain: true, time: "dusk", shots: [{ say: "In the rain", when: "e._phase==='go'&&j.b.n>1&&j.home<0", later: 0.5 }] },
    ],
    weightlifting: [
        { shots: [{ say: "The card", when: "!!document.querySelector('.intro-card')", later: 0.8 }, { say: "Name your weight", when: "e.naming", later: 0.9 }, { say: "The pull", when: "j.human&&j.l.phase==='pull'", later: 0.4 }, { say: "The crowd shouts when to push", when: "j.human&&j.l.phase==='stand'", later: 1.1 }, { say: "Three white lights", when: "j.human&&j.l.phase==='good'", later: 0.7 }, { say: "The replay", when: `${RECAP}50` }] },
        WENT("emptyHanded", 0.6), WENT("takenAlong", 0.8), WENT("pinned", 0.6), WENT("seesaw", 0.8),
        { players: 4, shots: [{ say: "Four players", when: "j.human&&j.l.phase==='stand'", later: 0.9 }] },
        { rain: true, time: "dusk", shots: [{ say: "In the rain", when: "j.human&&j.l.phase==='stand'", later: 0.9 }] },
    ],
    clays: [
        { shots: [{ say: "The card", when: "!!document.querySelector('.intro-card')", later: 0.8 }, { say: "One at a time", when: "e._phase==='go'&&e._range.phase==='fly'&&e._range.clays[0].t>.2", later: 0.1 }, { say: "Two with one shot", when: "e._part==='pairs'&&j.s.twos>0", later: 0.06 }, { say: "The replay", when: `${RECAP}45` }, { say: "A gold one", when: "e._part==='flurry'&&e._range.clays.some(c=>c.gold&&c.t>.25)", later: 0.1 }, { say: "The end", when: "e._phase==='post'&&e._part==='flurry'&&!g.replay.playing&&!!document.querySelector('.mark-plate, .mark')", later: 0.6 }] },
        WENT("bothBarrels"), WENT("rubberDuck", 0.7), WENT("handDelivered", 0.6), WENT("allTheWayRound", 0.7),
        { players: 4, shots: [{ say: "Four players", when: "e._part==='pairs'&&e._phase==='go'&&e._range.phase==='fly'&&e._range.clays[0].t>.15", later: 0.1 }] },
        { rain: true, time: "dusk", shots: [{ say: "In the rain", when: "e._phase==='go'&&e._range.phase==='fly'&&e._range.pull>1&&e._range.clays[0].t>.2", later: 0.1 }] },
    ],
};

const browser = await launch();
for (const id of ids) {
    const pictures = [];
    for (const { shots, players = 1, wrong, rain = false, time = "day" } of SHEETS[id]) {
        if (wrong && !BLOOPERS[wrong]) throw new Error(`no blooper ${wrong}`);
        const { page, errors } = await open({ browser, query: `manual=1&quality=${quality}${wrong ? "" : `&bot=${players}`}`, viewport: { width: 1280, height: 800 } });
        if (wrong) await page.evaluate(scriptedPlayer);
        await page.evaluate(
            async ([id, players, wrong, rain, time]) => {
                const g = window.__game;
                g.brisk = wrong || players > 1 || rain ? "all" : "";
                g.players = players;
                g.save.data.settings.replays = true;
                g.runEvent(id, g.makeField(), { luck: 1976, time, rain });
                while (!g._event) await new Promise((r) => setTimeout(r, 30));
                if (!wrong) return;
                const KEYS = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", action: "Space" };
                const tape = [];
                const from = g._clock;
                g.frameHooks.add(() => {
                    for (const p of tape.filter((p) => from + p.at <= g._clock)) {
                        window.dispatchEvent(new KeyboardEvent(p.down ? "keydown" : "keyup", { code: KEYS[p.a], bubbles: true }));
                        tape.splice(tape.indexOf(p), 1);
                    }
                });
                window.__player.start((a, down, at) => tape.push({ a, down, at }), wrong);
            },
            [id, players, wrong, rain, time]
        );
        for (const { say, when, later = 0 } of shots) {
            const got = await page.evaluate(
                async ([when, later]) => {
                    const g = window.__game;
                    const is = new Function("e", "j", "g", `try { return ${when} } catch { return false }`);
                    for (let k = 0; k < 60 * 240; k++) {
                        const e = g._event;
                        if (!e) return false;
                        const j = (e._riders ?? e._shooters)?.find((r) => r.c.isPlayer) ?? e._jump ?? e._lifter;
                        if (is(e, j, g)) {
                            // (the last third of a second frame by frame: the camera and the smoke have a memory)
                            const run = Math.max(0, later - 0.33);
                            if (run) await g.advance(run, 1 / 60, false, true);
                            for (let m = 0; m < Math.round(Math.min(later, 0.33) * 30) + 1; m++) await g.advance(1 / 30, 1 / 60, true, true);
                            return true;
                        }
                        // (the card waits to be read)
                        if (k % 60 === 59 && document.querySelector(".intro-card")) for (const kind of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(kind, { code: "Space", bubbles: true }));
                        await g.advance(1 / 60, 1 / 60, false, true);
                    }
                    return false;
                },
                [when, later]
            );
            await page.waitForTimeout(120);
            console.log(`${got ? "  ok  " : "  FAIL"} ${id}: ${say ?? BLOOPERS[wrong].name}`);
            if (got) pictures.push({ say: say ?? BLOOPERS[wrong].name, src: `data:image/jpeg;base64,${(await page.screenshot({ type: "jpeg", quality: 90 })).toString("base64")}` });
        }
        if (errors.length) console.log("  FAIL", errors[0]);
        await page.close();
    }
    const sheet = await browser.newPage({ viewport: { width: 1960, height: 400 } });
    await sheet.setContent(`<style>
        body { margin: 0; padding: 24px; background: #f6ecd2; color: #211b36; font: 600 20px system-ui, sans-serif; }
        h1 { margin: 0 0 18px; font-size: 38px; }
        main { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
        figure { margin: 0; } img { width: 100%; display: block; border: 3px solid #211b36; box-sizing: border-box; }
        figcaption { margin-top: 6px; }
    </style><h1>${EVENT_INFOS[id].name}</h1><main>${pictures.map((p) => `<figure><img src="${p.src}"><figcaption>${p.say}</figcaption></figure>`).join("")}</main>`);
    await sheet.waitForTimeout(400);
    await sheet.screenshot({ path: resolve(out, `${id}.jpg`), type: "jpeg", quality: 80, fullPage: true });
    await sheet.close();
    console.log(`       ${out}/${id}.jpg, ${pictures.length} pictures`);
}
await browser.close();
