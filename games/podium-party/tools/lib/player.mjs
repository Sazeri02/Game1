/**
 * A person at the keys, more or less: it watches the event in play and presses buttons, with a hand
 * that is up to 25 ms out, unlike the test bot, which reaches into the event itself. Runs in the page.
 * `window.__player.start(press)` sits it down: `press(button, down, at)` hears of every press, timed from
 * the start; `stop()` gets it up again. (`at` is never less than half a tick ahead.) A fourth argument says
 * whether it is one end of a hold, for a check that plays with "Tap" instead of "Hold".
 * `start(press, id)` has it get one thing wrong on purpose: the blooper of that name (src/game/bloopers.ts).
 */
export function scriptedPlayer() {
    const TICK = 1 / 120;
    const g = window.__game;
    let from = 0;
    let press = null;
    let wrong = null;
    let seed = 7;
    const rnd = () => (((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) & 0xffff) / 0xffff;
    /** a hand is this far out (seconds) */
    const hand = () => (rnd() + rnd() - 1) * 0.025;
    const down = new Map();
    let quiet = 0;
    const now = () => g._clock;
    const send = (a, d, after = 0, held = true) => {
        // half-way between two ticks, so nobody's rounding decides which one it belongs to
        const at = Math.ceil((now() + after - from) / TICK) * TICK + TICK / 2;
        press(a, d, at, held);
    };
    const hold = (a, want) => {
        if (!!down.get(a) === want) return;
        down.set(a, want);
        send(a, want);
    };
    const tap = (a, after = 0) => {
        if (down.get(a)) return;
        send(a, true, after, false);
        send(a, false, after + 0.045, false);
    };
    /** once every `gap` seconds at most */
    const nudge = (a, gap) => {
        if (now() < quiet) return;
        quiet = now() + gap;
        tap(a);
    };
    /** one decision per moment: `key` names it */
    let done = new Set();
    const once = (key, fn) => {
        if (done.has(key)) return;
        done.add(key);
        fn();
    };
    let beat = null;
    /** taps the feet on the beat */
    const run = (st) => {
        const next = st.nextBeat();
        if (beat?.st !== st || beat.next !== next) beat = { st, next, off: hand(), said: false };
        if (beat.said || st.steps + st.cadence * TICK * 1.5 < next + beat.off * st.cadence) return;
        beat.said = true;
        tap(st.suggested(next));
    };

    /** Who has the baton, who is waiting for it, and what is between them. */
    const handover = (t) => {
        const inn = t.squad[t.leg % t.squad.length];
        const out = t.squad[(t.leg + 1) % t.squad.length];
        return { inn, out, gap: out.s - inn.s };
    };
    let beat2 = null;

    /** Ten bounces: press at the bottom, hold for as many turns as there is air for, let go feet down, steer for `to`. */
    const bounce = (r, { to = 0, turns = null, extra = 0 } = {}) => {
        const b = r.b;
        const key = `${b.n}${b.landings.length}`;
        if (r.home >= 0 || b.phase === "down" || b.phase === "done") return void (hold("action", false), hold("left", false), hold("right", false));
        if (b.toBottom <= hand() + TICK && !b.pressed && b.n < 10) once(`press${key}`, () => hold("action", true));
        if (b.phase !== "air") return;
        const most = turns ?? Math.max(1, [0.95, 1.56, 2.22, 2.88, 3.6].filter((s) => b.air > s).length);
        if (b.spinning && b.ifOpened() >= most * 2 * Math.PI - 0.12 + extra + hand() * 8) once(`open${key}`, () => hold("action", false));
        else if (!b.spinning && b.t > 0.1 && b.air - b.t < 0.42) hold("action", false);
        const drift = (b.x + b.vx * Math.max(0, b.air - b.t) - to) * (g.house.mirror ? -1 : 1);
        hold("left", drift > 0.12);
        hold("right", drift < -0.12);
    };
    const PLAY = {
        race(e) {
            const r = e._runners.find((x) => x.c.isPlayer);
            const hurdles = e.info.id === "hurdles";
            if (e._phase === "post") return nudge("action", 1.5);
            if (e._phase === "marks") done.clear();
            if (e._phase === "set") return void once("set", () => ((down.set("action", true), send("action", true, 0.95))));
            if (e._phase !== "race" || r.finished) return hold("action", false);
            const st = r.stride;
            if (!r.started) return void once("gun", () => (down.set("action", false), send("action", false, 0.15 + Math.abs(hand()))));
            run(st);
            if (hurdles) {
                const at = 13.72 + r.next * 9.14;
                const layout = window.__layout?.hurdles ?? { first: at, spacing: 0 };
                const next = layout.first + r.next * layout.spacing;
                if (!r.jumping && r.next < 10 && r.dist + r.speed * TICK * 1.5 >= next - 2.05) once(`jump${r.next}`, () => tap("action"));
                return;
            }
            if (r.dist < 40) return hold("action", st.speed < 7.4);
            if (e._length - r.dist < r.speed * 0.22) once("dip", () => tap("action"));
        },
        swim(e) {
            const s = e._swimmers.find((x) => x.c.isPlayer);
            if (e._state === "post") return nudge("action", 1.5);
            if (e._state !== "race") return void done.clear();
            if (s.phase === "block") return void once("gun", () => tap("action", 0.17));
            if (["dive", "flip", "glide", "stream"].includes(s.phase)) return hold("action", s.phase === "flip" || s.phase === "dive" || s.v > s.vCruise + 0.05);
            hold("action", false);
            if (s.phase !== "swim") return;
            // (along the swim, the wall in mid-pool is at nought)
            const togo = -s.x;
            if (!s.turned && togo < 3.2) return void (togo <= 1.25 + s.v * TICK * 2 && once("flip", () => tap("action")));
            if (s.o2 < 0.35 && s.breathing <= 0) nudge("action", 0.6);
            const since = e.time - s.lastStroke;
            if (beat?.at !== s.lastStroke) beat = { at: s.lastStroke, off: hand(), said: false };
            if (!beat.said && since >= 0.42 + beat.off) {
                beat.said = true;
                tap(s.lastSide === "left" ? "right" : "left");
            }
        },
        relay(e) {
            const t = e._mine[0];
            if (e._phase === "post") return nudge("action", 1.5);
            if (e._phase !== "race") return void done.clear();
            if (t.finished) return;
            const p = t.pilots[0];
            if (!t.started) return void once("gun", () => tap("left", 0.17));
            if (p.legs) run(p.legs);
            const { inn, out, gap } = handover(t);
            const sw = t.swap;
            if (t.leg < 3 && sw.stage === "wait" && out.part === "wait" && gap - inn.v * TICK * 1.5 <= 13.15) once(`go${t.leg}`, () => tap("action"));
            if (sw.stage === "stick" && sw.errIn === null) {
                if (beat2?.at !== sw.at) beat2 = { at: sw.at, off: hand() };
                if (e.time - sw.at >= 0.9 + beat2.off - TICK * 1.5) once(`hands${t.leg}`, () => tap("action"));
            }
            if (t.leg === 3 && 400 - inn.s < inn.v * 0.22) once("dip", () => tap("action"));
        },
        javelin(e, t) {
            if (t.phase === "wait") return void (done.clear(), t.t > 1 && nudge("left", 0.5));
            const line = window.__layout.javelin.lineX;
            if (t.phase === "run") {
                run(e._runup.stride);
                const left = line - t.x;
                if (!t.cross && left <= 12.8) once("cross", () => tap("action"));
                if (left < 2.6) once("block", () => hold("action", true));
            }
            if (t.phase === "windup" && t.angle >= 38) hold("action", false);
        },
        longJump(e, j) {
            if (j.phase === "wait") return void (done.clear(), j.t > 1 && nudge("left", 0.5));
            if (j.phase === "run") {
                run(j.runup.stride);
                if (window.__layout.longJump.boardX - (j.x + j.toe) < j.speed * TICK * 2 + 0.12) once("plant", () => hold("action", true));
            } else if (j.phase === "angle") hold("action", j.angle < 43);
            else if (j.phase === "air") {
                hold("action", false);
                const u = j.t / j.flightT;
                if (u < 0.68) nudge(j.hitchLast === "left" ? "right" : "left", 0.17);
                else if (u > 0.85) once("reach", () => tap("action"));
            }
        },
        hammer(e, s) {
            const TAU = Math.PI * 2;
            if (s.phase === "wait") return void (done.clear(), s.t > 0.8 && nudge("action", 0.5));
            const low = Math.PI / 2;
            if (s.phase === "spin") {
                const goal = low + (s.turns + 1) * TAU;
                const key = `turn${s.turns}`;
                if (s.angle + s.omega * TICK * 1.5 >= goal + (beat?.key === key ? beat.off : (beat = { key, off: hand() }).off) * s.omega) once(key, () => tap("action"));
            } else if (s.phase === "release") {
                const top = low + (s.turns + s.releaseLoops + 1) * TAU - Math.PI;
                if (s.angle + s.omega * g.timeScale * TICK * 1.5 >= top + 0.05) once(`go${s.releaseLoops}`, () => tap("action"));
            }
        },
        poleVault(e, v) {
            if (v.phase === "wait") return void (done.clear(), v.t > 1 && nudge("left", 0.5));
            if (v.phase === "run") {
                run(v.runup.stride);
                if (v.spot - v.x < v.speed * TICK * 2 + 0.05) once("plant", () => tap("action"));
            } else if (v.phase === "ride") {
                if (v.s >= 0.415 && isNaN(v.invertAt)) once("invert", () => tap("action"));
                if (v.s >= 0.925 && !isNaN(v.invertAt)) once("fly", () => tap("action"));
            }
        },
        highJump(e, j) {
            if (j.phase === "wait") return void (done.clear(), hold("action", false), j.t > 0.9 && nudge("left", 0.5));
            if (j.phase === "run") {
                hold("action", false);
                const r = j.run;
                const n = Math.floor(r.steps + 0.5);
                if (n > 0 && n < 9 && -r.timeTo(n) >= hand()) once(`f${n}`, () => tap(r.suggested(n)));
                if (r.jumpError() >= -TICK) once("jump", () => tap("action"));
            } else if (j.phase === "fly") hold("action", j.u >= 0.36 && j.u < 0.665);
            else hold("action", false);
        },
        weightlifting(e, j) {
            const l = j.l;
            const steer = (n) => (hold("left", n < 0), hold("right", n > 0));
            if (j.phase === "wait") return void (done.clear(), steer(0), hold("action", false), j.t > 0.5 && nudge("action", 0.7));
            if (j.phase !== "lift") return void (steer(0), hold("action", false));
            if (l.phase === "grip") return void (l.next <= TICK ? hold("action", true) : hold("action", false));
            if (l.phase === "pull") return hold("action", l.next > TICK);
            if (l.phase === "stand") {
                const n = l.shouts.length;
                if (l.next <= TICK) once(`shout${n}`, () => tap("action"));
            }
            const lean = l.tilt + l.turn * 0.45;
            steer((Math.abs(lean) > 2 ? Math.sign(lean) : 0) * (g.house.mirror ? -1 : 1));
        },
        clays(e, r = e._mine?.[0]) {
            const range = e._range;
            const s = r?.s;
            const steer = (n) => (hold("left", n < 0), hold("right", n > 0));
            const mirror = g.house.mirror ? -1 : 1;
            if (!s || e._phase !== "go" || s.fallen) return void steer(0);
            const all = range.clays.filter((c) => s.up(c));
            const plain = all.filter((c) => !c.gold);
            const flown = (c, t = c.t) => c.from * (1 - (c.gold ? 1.62 : 1.5) / 0.45 * (1 - Math.exp(-0.45 * t)));
            const go = (x, near = 0.03) => {
                const d = x - s.x - s.u * 0.05;
                steer(Math.abs(d) < near ? 0 : Math.sign(d) * mirror);
            };
            // a pair: stand in the middle, and have both
            if (range.clays.length === 2 && plain.length === 2 && plain[0].t < 0.85) {
                go(0);
                if (flown(plain[0], plain[0].t + TICK) * plain[0].from <= 0.004) once(`cross${e._part}${range.pull}`, () => tap("action"));
                return;
            }
            const c = all.filter((c) => c.t > 0.18).sort((a, b) => Number(b.gold) - Number(a.gold) || b.t - a.t)[0];
            if (!c) return go(0);
            const x = flown(c);
            const v = flown(c, c.t + 0.05) - x;
            const gap = (x - s.x) * Math.sign(v);
            if (gap > -0.02 || Math.abs(s.u) > 0.9) go(x + Math.sign(v) * (0.12 + 0.1 * Math.abs(gap)));
            else steer(0);
            if (Math.abs(x + (v / 0.05) * TICK - s.u * TICK - s.x) < 0.02) nudge("action", 0.26);
        },
        trampoline(e) {
            if (e._phase !== "go") return void (done.clear(), hold("action", false), hold("left", false), hold("right", false), e._phase === "post" && nudge("action", 1.1));
            bounce(e._mine[0]);
        },
        dive(e, d) {
            if (d.phase === "stand") return void (done.clear(), hold("action", d.ready));
            if (d.phase === "spring") return hold("action", d.ring < 0.82);
            if (d.phase === "air") return hold("action", d.t > 0.05 && d.flight.opening(d) < d.sheet.dive.halves * Math.PI + 0.02);
            hold("action", false);
        },
        archery(e, s) {
            if (s.phase === "ready" || s.phase === "draw") {
                const off = s.wind.x - s.windage;
                hold("right", off > 0.3);
                hold("left", off < -0.3);
                return hold("action", Math.abs(off) <= 0.3 || s.phase === "draw" || s.t > 3);
            }
            hold("left", false);
            hold("right", false);
            if (s.phase !== "aim") return hold("action", false);
            const want = -s.wind.y * 0.045;
            hold("up", s.aim.y < want - 0.02);
            hold("down", s.aim.y > want + 0.02);
            hold("action", !(s.hold > 1.5 && s.lull && s.calm > 0.6));
        },
    };

    /**
     * The ways to get it wrong. Each gets the event and the attempt, and returns true for as long as it has
     * the keys; the rest of the time the good player above carries on.
     */
    const layout = window.__layout;
    const runner = (e) => e._runners.find((x) => x.c.isPlayer);
    const swimmer = (e) => e._swimmers.find((x) => x.c.isPlayer);
    const racing = (e, r) => e._phase === "race" && r.started && !r.finished;
    const hands = () => (hold("action", false), true);
    const WRONG = {
        faceplant: (e, r = runner(e)) => racing(e, r) && r.dist < 60 && !r.done.has("faceplant") && (run(r.stride), hold("action", true), true),
        rolled: (e) => e._phase === "set" && !e._falseStarts && (hold("action", true), true),
        splits: (e, r = runner(e)) => racing(e, r) && r.dist > 45 && !r.done.has("splits") && hands(),
        dipSlide: (e, r = runner(e)) => racing(e, r) && (e._length - r.dist < 14.5 ? (once("early", () => tap("action")), true) : r.dist > 60 && (run(r.stride), true)),
        shortcut: (e, r = runner(e)) => racing(e, r) && !r.done.has("shortcut") && (run(r.stride), hold("action", false), true),
        wearing: (e, r = runner(e)) => racing(e, r) && !r.done.has("wearing") && (run(r.stride), hold("action", false), true),
        astride: (e, r = runner(e)) => {
            if (!racing(e, r) || r.done.has("astride")) return false;
            const next = layout.hurdles.first + r.next * layout.hurdles.spacing;
            run(r.stride);
            if (!r.jumping && next - r.dist < 3.35) once(`far${r.next}`, () => tap("action"));
            return true;
        },
        sandSlide: (e, j) => j.phase === "run" && (run(j.runup.stride), hold("action", false), true),
        pogo: (e, j) => j.phase === "angle" && (hold("action", j.angle < 76), true),
        flop: (e, j) => j.phase === "angle" && hands(),
        satDown: (e, j) => j.phase === "air" && (hold("action", false), j.t / j.flightT > 0.3 && once("soon", () => tap("action")), true),
        ostrich: (e, j) => j.phase === "air" && hands(),
        teeter: (e, t) => t.phase === "run" && layout.javelin.lineX - t.x < 5 && (run(e._runup.stride), layout.javelin.lineX - t.x < 0.35 && once("late", () => hold("action", true)), true),
        moonshot: (e, t) => (t.phase === "run" && layout.javelin.lineX - t.x < 5 ? (once("soon", () => hold("action", true)), true) : t.phase === "windup" && (hold("action", t.angle < 72), true)),
        wormBurner: (e, t) => t.phase === "windup" && hands(),
        caged: (e, s) => s.phase === "release" && (s.angle >= Math.PI / 2 + (s.turns + s.releaseLoops + 1) * Math.PI * 2 - Math.PI + 1.5 && once("wide", () => tap("action")), true),
        towed: (e, s) => s.phase === "release",
        dizzy: (e, s) => s.phase === "spin" && s.turns < 3,
        tookBar: (e, v) => v.phase === "ride" && (v.s >= 0.415 && isNaN(v.invertAt) && once("invert", () => tap("action")), v.s >= 0.72 && once("soon", () => tap("action")), true),
        sender: (e, v) => v.phase === "ride",
        metMat: (e, v) => v.phase === "run" && (run(v.runup.stride), true),
        limbo: (e, j) => j.phase === "run" && j.run.steps > 7.6 && hands(),
        tooSoon: (e, j) => j.phase === "run" && j.run.jumpError() > -0.42 && (once("early", () => tap("action")), true),
        goingDown: (e, j) => j.phase === "fly" && hands(),
        banana: (e, j) => (j.phase === "run" ? j.run.jumpError() >= -TICK && (hold("action", true), true) : (j.phase === "fly" || j.phase === "land") && (hold("action", true), true)),
        earlyBird: (e) => e._state === "marks" && !swimmer(e).falseStarts && (once("early", () => tap("action", 0.6)), true),
        dozed: (e, s = swimmer(e)) => e._state === "race" && s.phase === "block",
        bonk: (e, s = swimmer(e)) => e._state === "race" && s.phase === "swim" && !s.turned && -s.x < 3.2 && hands(),
        gasp: (e, s = swimmer(e)) => {
            if (e._state !== "race" || s.phase !== "swim" || s.turned || s.o2 > 0.4 || -s.x < 3.2) return false;
            const since = e.time - s.lastStroke;
            if (beat?.at !== s.lastStroke) beat = { at: s.lastStroke, off: 0, said: false };
            if (!beat.said && since >= 0.42) ((beat.said = true), tap(s.lastSide === "left" ? "right" : "left"));
            return true;
        },
        walkedOff: (e, d) => d.phase === "spring" && (hold("action", true), true),
        cannonball: (e, d) => d.phase === "air" && (hold("action", true), true),
        smack: (e, d) => d.phase === "air" && (hold("action", d.t > 0.05 && d.flight.opening(d) < d.sheet.dive.halves * Math.PI - 1.35), true),
        offSheet: (e, d) => d.phase === "air" && (hold("action", d.t > 0.05 && d.flight.opening(d) < (d.sheet.dive.halves - 1) * Math.PI + 0.02), true),
        scenery: (e, s) => s.phase === "aim" && (hold("left", s.aim.x < 1.15), hold("action", s.aim.x < 1.1 || !s.lull), true),
        overWall: (e, s) => s.phase === "aim" && (hold("action", true), true),
        twanged: (e, s) => s.phase === "aim" && hands(),
        toes: (e, s) => s.phase === "ready" && hands(),
        butterfingers: (e, t = e._mine?.[0]) => e._phase === "race" && t.swap.stage === "stick" && (run(t.pilots[0].legs), true),
        hotPotato: (e, t = e._mine?.[0]) =>
            e._phase === "race" && t.swap.stage === "stick" && !e._done.has(`hot${t.i}`) && (run(t.pilots[0].legs), e.time - t.swap.at > 1.09 && once(`hot${t.leg}`, () => tap("action")), true),
        pileUp: (e, t = e._mine?.[0]) => e._phase === "race" && t.started && t.leg < 3 && t.swap.stage === "wait" && !t.finished && (run(t.pilots[0].legs), true),
        ranOff: (e, t = e._mine?.[0]) =>
            e._phase === "race" && t.started && t.leg < 3 && t.swap.stage === "wait" && !e._done.has(`ran${t.i}`) && (run(t.pilots[0].legs), handover(t).gap < 22.5 && once(`ran${t.leg}`, () => tap("action")), true),
    };

    const pulling = (j) => j.phase === "lift" && j.l.phase === "pull";
    Object.assign(WRONG, {
        emptyHanded: (e, j) => pulling(j) && j.l.t > 0.3 && hands(),
        takenAlong: (e, j) => pulling(j) && (hold("action", true), true),
        pinned: (e, j) => j.phase === "lift" && j.l.phase === "stand" && j.l.shouts.length > 0 && hands(),
        seesaw: (e, j) => j.phase === "lift" && j.l.phase === "stand" && (hold("right", j.l.tilt < 0), hold("left", j.l.tilt >= 0), true),
    });

    const waiting = (e) => e._phase === "go" && e._range.phase === "wait" && e._range.pull > 0;
    Object.assign(WRONG, {
        bothBarrels: (e, r = e._mine?.[0]) => e._phase === "go" && e._range.phase === "fly" && r.s.up(e._range.clays[0]) && !r.s.fallen && (once(`both${e._range.pull}`, () => (tap("action"), tap("action", 0.075))), true),
        rubberDuck: (e) => waiting(e) && (once(`duck${e._range.pull}`, () => tap("action")), true),
        handDelivered: (e) => e._phase === "go" && (hold("left", false), hold("right", false), true),
        allTheWayRound: (e) => e._phase === "go" && (hold("right", true), true),
    });

    const midAir = (e, r = e._mine?.[0]) => e._phase === "go" && r.home < 0 && !r.b.landings.some((l) => l.fall);
    Object.assign(WRONG, {
        tumbleDryer: (e, r = e._mine?.[0]) => midAir(e) && r.b.n > 1 && (bounce(r, { turns: 1, extra: 1.7 }), true),
        headFirst: (e, r = e._mine?.[0]) => midAir(e) && r.b.n > 1 && (bounce(r, { turns: 1, extra: 3.2 }), true),
        mindTheGap: (e, r = e._mine?.[0]) => midAir(e) && r.b.n > 1 && (bounce(r, { to: 1.55 }), true),
        nextDoor: (e, r = e._mine?.[0]) => midAir(e) && r.b.n > 1 && (bounce(r, { to: 2.6 }), true),
    });

    const act = () => {
        const e = g._event;
        if (!e) return;
        // whoever got it wrong is made to watch
        if (wrong && g.replay.playing) return hold("action", false);
        if (document.querySelector(".intro-card")) return nudge("action", 0.7);
        if (e.offering) return nudge("right", 0.6);
        if (e.naming || document.querySelector(".divesheet, .ds-dive")) return nudge("action", 0.8);
        if (document.querySelector(".team-card")) return nudge("action", 0.8);
        if (e._riders) return wrong?.(e) || PLAY.trampoline(e);
        if (e._shooters) return wrong?.(e) || PLAY.clays(e);
        if (e._teams) return wrong?.(e) || PLAY.relay(e);
        if (e._runners) return wrong?.(e) || PLAY.race(e);
        if (e._swimmers) return wrong?.(e) || PLAY.swim(e);
        const [kind, t] = Object.entries({ javelin: e._throw, longJump: e._jump?.runup ? e._jump : null, hammer: e._spin, poleVault: e._vault, dive: e._dive, highJump: e._jump?.run ? e._jump : null, archery: e._shot, weightlifting: e._lifter }).find(([, x]) => x && typeof x === "object" && x.phase) ?? [];
        if (!t || t.phase === "done") return void hold("action", false);
        if (t.c ? !t.c.isPlayer : !t.p1) return nudge("action", 1.1);
        if (!wrong?.(e, t)) PLAY[kind](e, t);
    };
    window.__player = {
        start(fn, id) {
            press = fn;
            wrong = id ? WRONG[id] : null;
            from = now();
            seed = 7;
            quiet = 0;
            beat = null;
            done = new Set();
            down.clear();
            g.frameHooks.add(act);
        },
        stop() {
            g.frameHooks.delete(act);
        },
    };
}
