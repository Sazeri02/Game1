// Balance probe: plays events solo with the test bot and prints the bot's mark against the rivals'.
//   node tools/balance.mjs [eventId,...] [--runs 3] [--difficulty normal,legend] [--query greed=2] [--fps 60] [--detail]
// --detail prints the bot's technique on each human javelin attempt (where it withdrew, clean
// crossover steps, block timing against the beat, foul), long jump (board, plant, steered steps,
// angle, hitch-kick, legs out) and dive (sheet, turned, entry), to check it plays like a skilled human.
import { open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const ids = (args[0] && !args[0].startsWith("--") ? args[0] : "swim,javelin,hammer").split(",");
const runs = Number(opt("runs", 3));
const levels = opt("difficulty", "normal,legend").split(",");
const query = opt("query", "");
const detail = args.includes("--detail");
// the game's own frame rate: at 30 fps every tap of the bot (like a person's key press) lands up
// to a whole 33 ms frame late, which costs a rhythm event like the swim about 2 % of its strokes
const fps = Number(opt("fps", 60));

const { page, browser, errors } = await open({ query: `manual=1&bot=1&quality=low&crowd=0${query ? "&" + query : ""}`, viewport: { width: 960, height: 540 } });
// (the high jump: feet, jump, arch, kick, and what each part had to spare)
if (detail)
    await page.evaluate(() => {
        let was = null;
        window.__game.frameHooks.add(() => {
            const j = window.__game._event?._jump;
            const phase = j?.run && j.c.isPlayer ? j.phase : null;
            if (was === "fly" && phase && phase !== "fly") window.__tech.push({ hj: { bar: j.bar, form: j.run.form, claps: j.run.claps, height: j.height, arch: (j.arched - 0.36) * 1200, kick: (j.kicked - 0.66) * 1200, spare: j.spare, ok: j.cleared } });
            was = phase;
        });
    });
// technique log: a frame hook watches the human's javelin run-up (withdraw, crossovers, block)
if (detail)
    await page.evaluate(() => {
        const g = window.__game;
        window.__tech = [];
        let last = null;
        let rec = null;
        // dive: the sheet, what was turned, the entry error and the tuck left at the water
        let dvLast = null;
        g.frameHooks.add(() => {
            const d = g._event?._dive;
            if (!d || !d.c?.isPlayer) {
                dvLast = null;
                return;
            }
            if (d.phase === "under" && dvLast === "air" && d.entry) {
                const e = d.entry;
                window.__tech.push({ dv: { code: d.sheet.code, halves: Math.round(e.somersaults * 2), plan: d.sheet.dive.halves, err: +e.err.toFixed(3), tuck: +e.tuck.toFixed(2), twists: e.halfTwists, rip: e.rip, power: +d.power.toFixed(2), showtime: d.showtime } });
            }
            dvLast = d.phase;
        });
        // long jump: board, plant, steered steps, angle, hitch-kick and legs-out timing
        let lj = null;
        let ljLast = null;
        g.frameHooks.add(() => {
            const j = g._event?._jump;
            if (!j?.runup || !j.c?.isPlayer) {
                ljLast = null;
                return;
            }
            if (j.phase === "run" && ljLast !== "run") lj = { err: null, micro: false, speed: null, angle: null, hitch: 0, reach: null, mark: null, foul: false };
            if (j.phase === "angle" && ljLast === "run" && lj) {
                const st = j.runup?.stride;
                lj.err = st ? Math.round(((st.steps - Math.round(st.steps)) / st.cadence) * 1000) : null;
                lj.micro = j.microOk;
                lj.speed = +j.speed.toFixed(2);
            }
            if (j.phase === "air" && ljLast === "angle" && lj) lj.angle = Math.round(j.angle);
            // Wait for the actual heels in the sand and use the judged toe, not a
            // fixed distance ahead of the runner's hips.
            if (j.phase === "land" && j.touched && lj) {
                lj.hitch = +j.hitch.toFixed(2);
                lj.reach = j.reached ? +j.reachU.toFixed(2) : null;
                lj.foul = j.foul;
                lj.mark = isFinite(j.mark) ? +j.mark.toFixed(2) : null;
                lj.board = lj.mark !== null ? +(j.landX - j.mark - j.toeX).toFixed(2) : null;
                window.__tech.push({ lj });
                lj = null;
            }
            ljLast = j.phase;
        });
        g.frameHooks.add(() => {
            const t = g._event?._throw;
            if (!t || !t.c?.isPlayer) {
                last = null;
                return;
            }
            if (t.cross && rec && rec.wx === null) rec.wx = t.x;
            if (t.phase === "run" && last !== "run") rec = { wx: null, from: null, cross: 0, block: null, err: null, foul: false, mark: null };
            if (t.phase === "windup" && last === "run" && rec) {
                const st = t.runup?.stride;
                rec.from = t.cross ? +t.crossFrom.toFixed(2) : null;
                rec.cross = t.crossSteps;
                rec.block = rec.wx !== null ? +(t.crossFrom - (t.x - rec.wx)).toFixed(2) : null;
                rec.err = st ? Math.round(((st.steps - Math.round(st.steps)) / st.cadence) * 1000) : null;
            }
            if ((t.phase === "stuck" || t.phase === "done") && last !== "stuck" && last !== "done" && rec) {
                rec.foul = t.foul;
                rec.mark = isFinite(t.mark) ? +t.mark.toFixed(2) : null;
                window.__tech.push(rec);
                rec = null;
            }
            last = t.phase;
        });
    });

// the attempt in play, as tools/gallery.mjs reads it
const phaseOf = () => {
    const e = window.__game._event;
    if (!e) return "none";
    if (e.offering) return "retake";
    if (e._runners) return e._phase;
    if (e._state && e.constructor.name === "Swimming") return e._state;
    const j = [e._jump, e._throw, e._spin, e._dive, e._shot].find((x) => x && typeof x === "object");
    if (!j) return "none";
    return (j.c ? j.c.isPlayer : !!j.p1) ? j.phase : "rival";
};
const idle = ["none", "wait", "pre", "retake", "done", "rival", "results", "post"];

for (const level of levels) {
    for (const id of ids) {
        const lines = [];
        for (let n = 0; n < runs; n++) {
            await page.evaluate(([ev, level]) => {
                const g = window.__game;
                g.save.data.settings.difficulty = level;
                g.save.data.settings.replays = false;
                window.__res = null;
                g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 99)]).then((o) => (window.__res = o), (e) => (window.__res = { error: String(e) }));
            }, [id, level]);
            // no keys until our event owns the screen: an Enter on the fading title can start a
            // game of its own that replaces it (see partycheck.mjs)
            await page.waitForFunction((ev) => window.__game._event?.info?.id === ev, id, { timeout: 30000 }).catch(() => {});
            let res = null;
            for (let i = 0; i < 1200 && !res; i++) {
                // keys only between attempts (cards, rivals, results): a tap mid-attempt would be a
                // breath, a withdrawal or a release the bot never asked for. A retake is declined.
                const phase = await page.evaluate(phaseOf);
                if (i % 3 === 0 && idle.includes(phase)) {
                    const k = phase === "retake" ? "ArrowRight" : i % 2 ? "Space" : "Enter";
                    await page.keyboard.down(k);
                    await page.evaluate((fps) => window.__game.advance(0.05, 1 / fps, false), fps);
                    await page.keyboard.up(k);
                }
                await page.evaluate((fps) => window.__game.advance(0.25, 1 / fps, false), fps);
                res = await page.evaluate(() => {
                    const r = window.__res;
                    if (!r) return null;
                    if (r.error || !r.rows) return { error: r.error ?? "no rows" };
                    const fmt = (v) => (isFinite(v) ? v.toFixed(2) : "x");
                    const me = r.rows.find((x) => x.competitor.isPlayer);
                    const others = r.rows.filter((x) => !x.competitor.isPlayer && isFinite(x.value)).map((x) => x.value);
                    return { me: fmt(me?.value), rank: me?.rank, field: others.slice(0, 3).map(fmt).join(" / ") };
                });
            }
            if (!res) await page.evaluate(() => { try { window.__game.quitEvent?.(); } catch {} });
            const stuck = res ? "" : `phase ${await page.evaluate(phaseOf)}, screen "${await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 120))}"`;
            lines.push(res ? (res.error ? `error ${res.error}` : `bot ${res.me} (#${res.rank})  top rivals ${res.field}`) : `did not finish: ${stuck}`);
            if (detail) {
                const tech = await page.evaluate(() => window.__tech.splice(0));
                for (const r of tech)
                    if (r.dv)
                        lines.push(`    ${r.dv.code}: turned ${r.dv.halves}/${r.dv.plan} halves, ${r.dv.twists} half twists, entry off ${r.dv.err} rad, tuck ${r.dv.tuck}, spring ${r.dv.power}${r.dv.rip ? ", RIP" : ""}${r.dv.showtime ? ", SHOWTIME" : ""}`);
                    else if (r.hj)
                        lines.push(`    ${r.hj.bar.toFixed(2)}: feet ${r.hj.form.toFixed(2)}, claps +${r.hj.claps}, worth ${r.hj.height.toFixed(3)}, arch ${r.hj.arch.toFixed(0)} ms, kick ${r.hj.kick.toFixed(0)} ms, ${Object.entries(r.hj.spare).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}`).join(", ")} cm${r.hj.ok ? "" : "  MISSED"}`);
                    else if (r.lj)
                        lines.push(`    ${r.lj.board ?? "-"} m behind the board, plant ${r.lj.err ?? "-"} ms off the beat${r.lj.micro ? ", penultimate drop" : ""}, ${r.lj.speed} m/s, ${r.lj.angle}°, hitch ${r.lj.hitch}, legs out at ${r.lj.reach ?? "-"}${r.lj.foul ? ", FOUL" : ""} -> ${r.lj.mark ?? "X"}`);
                    else
                        lines.push(`    withdrew ${r.from ?? "-"} m, ${r.cross} clean crossovers, block ${r.block ?? "-"} m out, ${r.err ?? "-"} ms off the beat${r.foul ? ", FOUL" : ""} -> ${r.mark ?? "X"}`);
            }
        }
        console.log(`${level} ${id}${query ? " " + query : ""}:\n  ${lines.join("\n  ")}`);
    }
}
console.log(errors.length ? `PAGE ERRORS: ${errors.slice(0, 3).join(" | ")}` : "no page errors");
await browser.close();
