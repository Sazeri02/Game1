// Pictures of the interface at the two sizes we hold ourselves to: a 1080p television and the
// Steam Deck. For looking at, not for pixel comparison.
//   node tools/uishots.mjs [--only pause,records] [--sizes 1920x1080,1280x800] [--out dir]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fakePads, launch, open, padDriver } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const only = opt("only", null)?.split(",");
const sizes = opt("sizes", "1920x1080,1280x800").split(",").map((s) => s.split("x").map(Number));
const out = resolve(opt("out", "tools/out/ui"));
mkdirSync(out, { recursive: true });

/** A party night with four of them, some way through it: what was scored so far is made up. */
const night = async (g, done) => {
    await SCENES.partyNight(g);
    await g.press(/^Start the evening$/);
    await g.page.evaluate((done) => {
        const w = window.__game;
        const n = w.partyNight;
        w.brisk = "all";
        w.input.bot = 4;
        n.stages.splice(0, 99, "sprint", "longJump", "archery", "halfTime", "swim", "dive", "hammer", "relay");
        const place = (id, k) => {
            const field = n.field.slice();
            const order = [...field.slice(k % 4, 4), ...field.slice(0, k % 4), ...field.slice(4)];
            return { eventId: id, calls: [0, 2, 1, 3, 1], rows: order.map((c, i) => ({ competitor: c, rank: i + 1, value: 10 - i * 0.3, display: (10 - i * 0.3).toFixed(2) })) };
        };
        const show = { rounds: [["Mascot Dash", [4, 2, 1, 0]], ["Tug of War", [2, 2, 0, 0]], ["Sack Race", [1, 4, 0, 2]]].map(([name, p]) => ({ id: "x", name, lines: p.map((points, i) => ({ seat: i + 1, points, said: points ? `${points} points` : "Nothing" })) })) };
        for (const [i, id] of n.stages.slice(0, done).entries()) {
            if (id === "halfTime") w.tonight.addShow(show);
            else w.tonight.add(place(id, i), i === 7);
            n.index++;
        }
        window.__screens.partyHub(w);
    }, done);
    await g.step(0.5);
};

/** A season `weeks` old, with the luck of this harness: runs through the engine, not the stadium. */
const season = (weeks, then = () => {}) => async (g) => {
    await g.page.evaluate(([weeks, then]) => {
        const w = window.__game;
        const S = window.__seasonal;
        const who = { nation: w.save.data.profile.nation };
        const s = (w.save.data.season = S.newSeason(1, 1976, who));
        let n = 7;
        const luck = () => ((n = (n * 16807) % 2147483647) / 2147483647);
        const run = (i, close = true) => {
            const m = S.enter(s, i);
            while (!S.meetingOver(s)) {
                const { rivals } = S.stillIn(s);
                const order = rivals.slice().sort(() => luck() - 0.5);
                order.splice(Math.floor(luck() * 4), 0, "you");
                const rank = order.indexOf("you") + 1;
                S.bank(s, order, { event: m.events[s.legs.length], rank, of: order.length, blank: false, close: luck() < 0.3, record: luck() < 0.06, best: luck() < 0.3, showtimes: luck() < 0.5 ? 1 : 0, peak: 4, showboat: luck() < 0.2, bloopers: luck() < 0.3 ? 1 : 0, wet: false });
            }
            if (close) S.closeMeeting(s);
        };
        const post = () => {
            S.openPost(s);
            while (s.time > 0 && s.post.length) S.reply(s, s.post[0], s.letters[s.post[0]] === 2 ? "open" : luck() < 0.6 ? "yes" : "no");
        };
        for (let k = 0; k < weeks; k++) {
            if (s.offer) S.answerSponsor(s, luck() < 0.6);
            run(k % 3);
            S.say(s, ["kind", "cheeky", "plain"][k % 3]);
            post();
            S.nextWeek(s, who);
        }
        new Function("S", "s", "run", "w", then)(S, s, run, w);
        window.__screens.seasonGo(w);
    }, [weeks, `(${then})(S, s, run, w)`]);
};

/** The daily circuit on a given rule's day, `legs` of it run, with a week and a streak behind it. */
const circuit = (rule, legs = 0) => async (g) => {
    const day = await g.page.evaluate(([rule, legs]) => {
        const w = window.__game;
        const C = window.__daily;
        // (a Friday or later, so that there is a week to look at)
        let day = 20_900;
        while (day < 22_000 && (C.routeOf(day).rule !== rule || C.weekday(day) < 4)) day++;
        const card = C.dailyCard(day);
        card.streak = { n: 11, longest: 23, last: day - 2, spared: true };
        card.record = 2140;
        card.completed = 37;
        card.week.days = [1180, 0, 640, 1905, 1320, 0, 0].map((n, i) => (i < C.weekday(day) ? n : 0));
        for (let i = 0; i < legs; i++) {
            const tier = ["Gold", "Silver", "Bronze"][i];
            C.bankLeg(card, { tier, boost: i === 0 && !C.RULES[rule].noDouble, mark: i === 1 && legs < 3 ? null : C.targetMark(day, i, tier) });
        }
        w.save.data.circuit = card;
        w.save.data.have = [];
        return day;
    }, [rule, legs]);
    await g.page.clock.setFixedTime(new Date((day + 0.5) * 86_400_000));
    await menu("mainMenu")(g);
    await g.step(0.3);
    await g.press(/^Sunset Circuit/);
};
const boards = (tab) => async (g) => {
    await circuit("fast", 3)(g);
    await g.page.evaluate(async () => {
        const w = window.__game, C = window.__daily, c = w.save.data.circuit, s = window.__platform.services;
        if (!s) return;
        await s.submit({ name: `daily_${C.ROUTES}_${c.day}`, lowest: false, time: false }, C.circuitTotal(c), C.packCard(c));
        await s.submit({ name: `daily_${C.ROUTES}_week_${c.week.id}`, lowest: false, time: false }, C.weekScore(c.week.days), c.week.days);
    });
    await g.step(0.3);
    await g.press(/^Scores$/);
    await g.step(0.3);
    if (tab) await g.press(tab);
};

/** Each scene gets the page at the title, does what it needs, and is photographed at the end. */
const menu = (name, ...rest) => (g) => g.page.evaluate(([n, r]) => window.__screens[n](window.__game, ...r), [name, rest]);
const event = (id, seconds = 1) => async (g) => {
    await g.page.evaluate((id) => { const w = window.__game; w.runEvent(id, [w.playerCompetitor(), ...w.makeOpponents(7, 3)], { again: () => {} }); }, id);
    await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    await g.step(seconds);
};
const games = async (g) => {
    await menu("championshipStart")(g);
    await g.step(0.4);
    await g.press(/Begin the Games/);
};
export const SCENES = {
    title: () => {},
    mainMenu: menu("mainMenu"),
    quickPlay: menu("eventSelect"),
    editor: menu("athleteEditor"),
    editorKit: async (g) => (await menu("athleteEditor")(g), await g.step(0.3), await g.page.evaluate(() => { const at = document.querySelector(".editor .panel"); at.scrollTop = at.scrollHeight; })),
    studio: async (g) => (await menu("athleteEditor")(g), await g.step(0.3), await g.press(/^The studio$/)),
    seasonSlots: async (g) => (await menu("mainMenu")(g), await g.step(0.3), await g.press(/^The Season/)),
    seasonDesk: season(4, (S, s) => { s.offer = null; }),
    seasonPhone: season(3, (S, s) => { s.offer = "pickles"; }),
    seasonMeeting: season(4, (S, s, run) => { s.offer = null; const m = S.enter(s, 2); while (s.legs.length < 2) S.bank(s, ["you", ...m.field], { event: m.events[s.legs.length], rank: 1, of: 8, blank: false, close: false, record: false, best: true, showtimes: 1, peak: 5, showboat: false, bloopers: 0, wet: false }); }),
    seasonPaper: season(5, (S, s, run) => { s.offer = null; run(1); }),
    seasonSaid: season(6, (S, s, run) => { s.offer = null; run(2); S.say(s, "cheeky"); }),
    seasonPost: season(6, (S, s, run) => { s.offer = null; run(0); S.say(s, "kind"); S.openPost(s); }),
    seasonInvite: season(9),
    seasonEnding: season(9, (S, s, run, w) => { S.finish(s, 1); w.save.data.seasons.finished[1] = 1; }),
    // the fullest a results board gets: viewers, a best, three notes and two things earned
    seasonResults: async (g) => {
        await g.page.evaluate(() => {
            const w = window.__game;
            w.save.data.career.events = 60;
            const f = w.makeField();
            const rows = f.map((x, i) => ({ competitor: x, rank: i + 1, value: 100 - i * 1.7, display: `${(100 - i * 1.7).toFixed(2)} m`, note: i ? "91.02 X 90.17" : "99.12 97.40 100.00, PB", assist: i ? undefined : "House rules" }));
            const o = { eventId: "javelin", rows, playerRow: rows[0], newRecord: true, personalBest: true, stats: { angleError: 0.4, showtimes: 1, best: 100, perfects: 9 }, bloopers: [] };
            const el = document.createElement("div");
            el.className = "circuit-score watched";
            // (the season's own strip, with reasons that do not often come together)
            const say = window.__say;
            el.innerHTML = `<b>${say("{n} watching", { n: say("{n} million", { n: "5.9" }) })}</b><span>${say("SHOWTIME")} +${say("{n}", { n: "1.8" })}</span><span>${say("A win")} +${say("{n}", { n: "1.4" })}</span><span>${say("A crowd in voice")} +${say("{n}", { n: "0.6" })}</span><span class='minus'>${say("That again?")} −${say("{n}", { n: "0.8" })}</span>`;
            window.__screens.results(w, o, { strip: el, onContinue() {} });
        });
        await g.step(1);
    },
    circuit: circuit("storm"),
    circuitHalf: circuit("finale", 2),
    circuitNoDouble: circuit("noDouble"),
    circuitDone: circuit("mirror", 3),
    circuitScores: async (g) => (await boards()(g), await g.press(/^Everybody$/)),
    circuitWeek: boards(/^This week$/),
    circuitMine: boards(/^Yours$/),
    records: async (g) => {
        await g.page.evaluate(() => { const d = window.__game.save.data; d.rivalry = { vance: { w: 4, l: 2 }, okafor: { w: 1, l: 5 }, lund: { w: 3, l: 3 } }; d.personalBests.sprint = 9.91; });
        await menu("records")(g);
    },
    recordsCareer: async (g) => (await SCENES.records(g), await g.step(0.2), await g.press(/^Career$/)),
    recordsHonours: async (g) => {
        await g.page.evaluate(() => { const b = window.__game.save.data.honours; for (const id of ["FIRST_EVENT", "FIRST_GOLD", "NO_MARK", "RIP"]) b[id] = Date.UTC(2027, 1, 14); });
        await SCENES.records(g);
        await g.step(0.2);
        await g.press(/^Honours$/);
    },
    recordsBloopers: async (g) => {
        await g.page.evaluate(() => { window.__game.save.data.bloopers = ["faceplant", "astride", "ostrich", "teeter", "towed", "sender", "dozed", "smack", "toes"]; });
        await SCENES.records(g);
        await g.step(0.2);
        await g.press(/^Bloopers$/);
    },
    recordsWorld: async (g) => {
        await g.page.evaluate(() => window.__platform.services.submit({ name: "best_sprint", lowest: true, time: true }, 9910));
        await SCENES.records(g);
        await g.step(0.2);
        await g.press(/^World$/);
        await g.page.waitForSelector(".world-sheet table");
    },
    credits: async (g) => (await SCENES.settingsGame(g), await g.press(/^Credits$/), await g.page.waitForSelector(".parts li")),
    licences: async (g) => (await SCENES.credits(g), await g.press(/^Read the licences$/), await g.page.waitForSelector(".licence-text")),
    honourSlip: async (g) => { await menu("mainMenu")(g); await g.page.evaluate(() => window.__game.honours.award("NO_MARK")); await g.step(0.5); },
    howToPlay: menu("howToPlay"),
    settings: menu("settings"),
    settingsControls: async (g) => (await menu("settings")(g), await g.step(0.3), await g.press(/^Controls$/)),
    settingsControlsClash: async (g) => {
        await SCENES.settingsControls(g);
        await g.page.evaluate(() => document.querySelector('[data-job="action"] .rb-box').click());
        await g.page.keyboard.press("KeyA");
        await g.step(0.1);
    },
    settingsControlsPad: async (g) => (await SCENES.settingsControls(g), await g.press(/^Player 2’s pad$/)),
    settingsAccess: async (g) => (await menu("settings")(g), await g.step(0.3), await g.press(/^Accessibility$/)),
    calibrate: async (g) => (await SCENES.settingsAccess(g), await g.press(/^Check the timing$/), await g.step(0.2), await g.press(/^Test the picture$/), await g.step(1.4)),
    join: async (g) => (await menu("eventSelect")(g), await g.step(0.2), await g.press(/^Party$/), await g.step(0.2), await g.page.keyboard.press("KeyA"), await g.step(0.2)),
    joinFull: async (g) => (await SCENES.join(g), await g.page.keyboard.press("ArrowUp"), await g.step(0.2), await g.pad.plug(0, "DualSense Wireless Controller (Vendor: 054c)"), await g.pad.plug(1), await g.step(0.1), await g.pad.tap("A"), await g.pad.tap("A", 1), await g.step(0.2)),
    quickPlayFour: async (g) => (await SCENES.joinFull(g), await g.press(/^Ready/), await g.step(0.4)),
    resultsFour: async (g) => {
        await g.page.evaluate(() => {
            const w = window.__game;
            w.players = 4;
            const [a, b, c, d, ...rest] = w.makeField();
            const run = (order, calls, id) => w.tonight.add({ eventId: id, calls, rows: order.map((x, i) => ({ competitor: x, rank: i + 1, value: 8.6 - i * 0.11, display: (8.6 - i * 0.11).toFixed(2) })) });
            run([b, rest[0], a, c, rest[1], d, rest[2], rest[3]], undefined, "sprint");
            const rows = [c, rest[0], a, rest[1], d, b, rest[2], rest[3]].map((x, i) => ({ competitor: x, rank: i + 1, value: 8.6 - i * 0.11, display: (8.6 - i * 0.11).toFixed(2), note: i === 2 ? "PB" : undefined }));
            const o = { eventId: "longJump", rows, playerRow: rows[2], newRecord: false, personalBest: true, stats: {}, calls: [0, 2, 4, 1, 3] };
            w.tonight.add(o);
            window.__screens.results(w, o, { onContinue() {}, onRetry() {} });
        });
        await g.step(1);
    },
    showCard: async (g) => { await g.page.evaluate(() => { const w = window.__game; w.players = 4; void w.runShow({ luck: 1976 }); }); await g.until(() => !!document.querySelector(".intro-card")); await g.step(0.5); },
    showResults: async (g) => { await night(g, 3); await g.press(/^Next:/); await g.until(() => !!document.querySelector(".show-results"), { seconds: 240, each: 0.5 }); await g.step(0.5); },
    partyNight: async (g) => (await SCENES.quickPlayFour(g), await menu("mainMenu")(g), await g.step(0.4), await g.press(/^Party night/), await g.step(0.4)),
    partyHub: (g) => night(g, 5),
    partyLast: (g) => night(g, 7),
    partyLeave: async (g) => (await night(g, 2), await g.press(/^Call it a night$/), await g.step(0.3)),
    partyFinal: async (g) => { await night(g, 8); await g.until(() => !!document.querySelector(".programme.final"), { seconds: 200, each: 0.5 }); await g.step(1); },
    flashNote: async (g) => { await g.page.evaluate(() => window.__screens.flashNote(window.__game, true)); },
    // the first time things happen: an event met, five bands lit, a second take offered
    introFresh: async (g) => (await event("poleVault")(g), await g.until(() => !!document.querySelector(".intro-card")), await g.step(0.5)),
    showtimeFirst: async (g) => {
        await event("longJump")(g);
        await g.press(/^Step up/);
        await g.until(() => window.__game._event._up);
        await g.page.evaluate(() => { const w = window.__game; const me = w._event.field.find((c) => c.isPlayer); w.hype.add(5, me); void w.introduceShowtime(me); });
        await g.step(1);
    },
    retakeFirst: async (g) => {
        await event("longJump")(g);
        await g.press(/^Step up/);
        await g.until(() => window.__game._event._up);
        await g.page.evaluate(() => { const w = window.__game; const e = w._event; const me = e.field.find((c) => c.isPlayer); w.hype.add(3.2, me); void e._offerRetake(me, NaN); });
        await g.step(2.6);
    },
    settingsAudio: async (g) => (await menu("settings")(g), await g.step(0.3), await g.press(/^Audio$/)),
    settingsGame: async (g) => (await menu("settings")(g), await g.step(0.3), await g.press(/^Game$/)),
    startOver: async (g) => (await SCENES.settingsGame(g), await g.press(/^Start over$/)),
    championshipStart: menu("championshipStart"),
    forecast: games,
    pause: async (g) => (await event("sprint")(g), await g.page.evaluate(() => window.__game.pause())),
    pauseWhy: async (g) => (await event("sprint")(g), await g.pad.plug(0), await g.step(0.2), await g.pad.tap("X"), await g.step(0.2), await g.pad.unplug(0)),
    pauseControls: async (g) => (await SCENES.pause(g), await g.press(/^Controls$/)),
    pauseSettings: async (g) => (await SCENES.pause(g), await g.press(/^Settings$/)),
    brokeDown: async (g) => (await games(g), await g.press(/^Next:/), await g.page.waitForFunction(() => !!window.__game._event), await g.step(0.5), await g.page.evaluate(() => { window.__game._event.tick = () => { throw new Error("planted for the picture"); }; }), await g.until(() => window.__game._recovering)),
    saveNotice: async (g) => { await g.page.evaluate(() => { window.__game.save.notice = { kind: "recovered", at: null }; window.__screens.title(window.__game); }); },
    naming: async (g) => (await menu("athleteEditor")(g), await g.step(0.3), await g.press(/^Athlete name$/)),
    importSave: async (g) => (await menu("settings")(g), await g.page.evaluate(() => window.__screens.confirmImport(window.__game, window.__game.save.exportText()))),
};

if (process.argv[1]?.endsWith("uishots.mjs")) {
    const browser = await launch();
    for (const [width, height] of sizes) {
        // (named by width, and by height too when two of the same width are asked for)
        const size = sizes.filter(([w]) => w === width).length > 1 ? `${width}x${height}` : width;
        for (const [name, run] of Object.entries(SCENES)) {
            if (only && !only.includes(name)) continue;
            const g = await open({ browser, viewport: { width, height }, query: `manual=1&steam=${process.env.STEAM ?? "mock"}`, init: fakePads });
            g.pad = padDriver(g);
            await run(g);
            // the wipe runs on the wall clock
            await g.page.waitForFunction(() => !window.__game._recovering && !document.querySelector(".wipe.on"), null, { timeout: 20000 });
            await g.page.waitForTimeout(500);
            await g.step(0.8, true);
            await g.page.screenshot({ path: `${out}/${name}-${size}.png` });
            const over = await g.page.evaluate(() => [...document.querySelectorAll("#ui > .screen:not(.leaving) .board, #ui > .screen:not(.leaving).programme, #ui > .screen:not(.leaving) .row.actions, .sc-ticket, .tour-card")].map((e) => [e.className, e.getBoundingClientRect()]).filter(([, r]) => r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1).map(([c, r]) => `.${c.split(" ").join(".")} runs from ${Math.round(r.top)} to ${Math.round(r.bottom)}`));
            if (over.length) console.log(`  OFF THE PAGE: ${over.join("; ")}`);
            if (g.errors.length) console.log(`${name} at ${width}: ${g.errors[0]}`);
            await g.context.close();
            console.log(`${name}-${size}.png`);
        }
    }
    await browser.close();
}
