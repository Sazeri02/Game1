// What tools/capture.mjs takes for the store page. Every one is the game being played (the test bot is at
// the keys): nothing is posed that a player could not get to, and nothing is painted on afterwards.
//
//   name     what the file is called            event, time, rain, players, luck   what is being played
//   when     (game) => is this the moment?      at      and this many seconds after it (or after the start)
//   view     a camera from src/capture.ts, or the event's own ("broadcast")          clean   hide the interface
//   setup    (game) => before the event         during  (game) => before every frame, all the way through
//   query    more URL flags                     secs    makes it a clip of that length    rate  0.5: half speed
//   music    false leaves the band out of a clip, for the cut to have one tune all through

/** The one the player is, in whatever is going on. */
const me = `(g._event?._runners ?? g._event?._swimmers ?? g._event?._riders ?? g._event?._shooters)?.find((r) => r.c.isPlayer) ?? g._event?._dive ?? g._event?._jump ?? g._event?._vault ?? g._event?._throw ?? g._event?._spin ?? g._event?._lifter`;
/** A function for the page, with \`p\` for the player's own part in it. */
const page = (body) => new Function("g", `const p = ${me}; const mine = !!p?.c?.isPlayer; return (${body});`);
const does = (body) => new Function("g", `const p = ${me}; const mine = !!p?.c?.isPlayer; ${body}`);

/** Over a barrier: how much of the way (0..1). */
const over = "(p.jumping ? (p.dist - p.jumpFrom) / p.jumpLen : -1)";

/** Opens the dive a third of a somersault too soon, as a beginner does. */
const FLOP = does("if (mine && p.phase === 'air') { g.input.bot = false; p.openErr = -1.3; }");

/** Ducks for the line at 26 metres. */
const FACE_FIRST = does("if (p?.stride && p.dist > 26 && !window.__leaning) { window.__leaning = true; g.input.bot = false; p.stride._bot = null; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); }");

/** Four bands from the crowd, and then past the board without jumping. */
const BANK_AND_OVERRUN = does("if (mine && window.__bands) { window.__bands = false; g.hype.add(4.2, p.c); } if (mine && p.phase === 'run' && p.x > -6) g.input.bot = false;");
const PODIUM = (g) => void g.runCeremony({ eventId: "hurdles", rows: [g.playerCompetitor(), ...g.makeOpponents(7, 1976)].map((competitor, i) => ({ competitor, value: 13 + i / 10 })) });

const STILLS = [
    // the first four tell the whole story: what you do, who with, what goes wrong, and what you can do about it
    { name: "01-showtime", event: "hurdles", time: "night", luck: 11, when: page(`g.hype.activeFor(p.c) && p.next >= 7 && ${over} > 0.35 && ${over} < 0.6 && !document.querySelector(".callout, .caption")`) },
    { name: "02-party", event: "sprint", time: "dusk", players: 4, luck: 5, when: page("p.dist > 55") },
    { name: "03-face-first", event: "sprint", time: "day", luck: 3, during: FACE_FIRST, when: page("p.stride?.tumbling > 0"), at: 0.42 },
    { name: "04-retake", event: "longJump", time: "dusk", luck: 9, query: "showtime=hold", setup: (g) => (window.__bands = true), during: BANK_AND_OVERRUN, when: (g) => !!document.querySelector(".rt"), at: 0.9 },
    { name: "05-vault", event: "poleVault", time: "dusk", luck: 4, when: page("mine && p.phase === 'fly'"), at: 1.0 },
    { name: "06-pool", event: "swim", time: "day", luck: 8, when: page("p.turned && p.phase === 'swim' && p.streak > 16 && !document.querySelector('.callout')") },
    { name: "07-rain", event: "sprint", time: "night", rain: true, luck: 21, when: page("p.dist > 97.5") },
    { name: "08-replay", event: "javelin", time: "dusk", luck: 6, when: (g) => !!document.querySelector(".rp-tags > :not(:empty)"), at: 0.8 },
    { name: "09-podium", setup: PODIUM, at: 14.5 },
    { name: "10-archery", event: "archery", time: "dusk", luck: 2, when: (g) => g._event._shot?.p1 && g._event._shot.phase === "draw", at: 0.5 },
    { name: "11-halftime", event: "halfTime", time: "dusk", players: 4, luck: 3, when: (g) => g._event._round?._runners?.some((r) => r.state === "floored" && r.x > g._event._round._runners[0].x - 6) , at: 0.35 },
    { name: "12-trampoline", event: "trampoline", time: "dusk", luck: 5, when: page("p.b.n >= 6 && p.b.phase === 'air'"), at: 0.7 },
];

// The trailer is cut from these (docs/steam/store/trailer.md says where each goes). No music in them: one tune
// runs all the way through the cut.
const clip = (name, secs, rest) => ({ name, secs, music: false, ...rest });
const CLIPS = [
    clip("a-gun", 5, { event: "sprint", time: "day", luck: 6, when: (g) => /^set/i.test(document.querySelector(".callout.cue")?.textContent ?? ""), at: 0.4 }),
    clip("b-hurdles", 4.5, { event: "hurdles", time: "day", luck: 11, when: page("p.next >= 1 && p.dist > 18") }),
    clip("c-face-first", 4, { event: "sprint", time: "day", luck: 3, during: FACE_FIRST, when: page("p.dist > 24") }),
    clip("c-clatter", 4, { event: "hurdles", time: "day", luck: 12, during: does("if (p?.next >= 4 && p.dist > 40) g.input.bot = false;"), when: page("p.next >= 4 && p.dist > 40") }),
    clip("d-red-flag", 5, { event: "longJump", time: "dusk", luck: 9, query: "showtime=hold", setup: (g) => (window.__bands = true), during: BANK_AND_OVERRUN, when: page("mine && p.phase === 'run' && p.x > -7") }),
    clip("e-retake-jump", 5.5, { event: "longJump", time: "dusk", luck: 9, when: page("mine && p.phase === 'run' && p.x > -9") }),
    clip("f-showtime", 6, { event: "hurdles", time: "night", luck: 11, during: does("window.__held = !!g.hype.activeFor?.(p?.c);"), when: page("g.hype.valueFor(p.c) > 4.4 || g.hype.activeFor(p.c)") }),
    clip("g-pool", 3.5, { event: "swim", time: "day", luck: 8, when: (g) => /MARKS|SET/i.test(document.querySelector(".callout.cue")?.textContent ?? ""), at: 1.2 }),
    clip("h-dive", 5, { event: "dive", time: "dusk", luck: 3, when: page("mine && p.phase === 'spring'") }),
    clip("i-flop", 5, { event: "dive", time: "day", luck: 3, during: FLOP, when: page("mine && p.phase === 'air' && p.t > 0.9") }),
    clip("j-vault", 4, { event: "poleVault", time: "dusk", luck: 4, when: page("mine && p.phase === 'plant'") }),
    clip("j-high-jump", 4.5, { event: "highJump", time: "day", luck: 5, when: page("mine && p.phase === 'run' && p.run.steps > 5") }),
    clip("j-trampoline", 5, { event: "trampoline", time: "dusk", luck: 5, when: page("p.b.n >= 6 && p.b.phase === 'air'") }),
    clip("j-clays", 5, { event: "clays", time: "day", luck: 5, when: page("g._event._part === 'pairs' && g._event._range.phase === 'wait'") }),
    clip("j-lift", 5.5, { event: "weightlifting", time: "night", luck: 5, when: page("mine && p.phase === 'lift' && p.l.phase === 'pull'") }),
    clip("k-hammer", 4, { event: "hammer", time: "day", luck: 7, when: page("mine && p.phase === 'spin' && p.t > 1.6") }),
    clip("l-javelin", 4, { event: "javelin", time: "dusk", luck: 6, when: page("mine && p.phase === 'windup'") }),
    clip("m-archery", 4, { event: "archery", time: "dusk", luck: 2, when: (g) => g._event._shot?.p1 && g._event._shot.phase === "aim", at: 0.6 }),
    clip("n-rain", 4, { event: "sprint", time: "night", rain: true, luck: 21, when: page("p.dist > 78") }),
    clip("o-replay", 4, { event: "javelin", time: "dusk", luck: 6, when: (g) => g.replay.playing, at: 1.2 }),
    clip("p-podium", 5, { setup: PODIUM, at: 11.5 }),
    clip("q-party", 5, { event: "sprint", time: "dusk", players: 4, luck: 5, when: page("p.dist > 40") }),
    clip("r-halftime", 5, { event: "halfTime", time: "dusk", players: 4, luck: 3, when: (g) => g._event._round?._runners?.some((r) => r.x > 0 && r.state === "run") }),
    clip("z-title", 5, { clean: false, at: 1 }),
];

export const SHOTS = [...STILLS, ...CLIPS];
