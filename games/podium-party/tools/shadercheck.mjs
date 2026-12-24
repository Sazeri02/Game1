// Nothing may be compiled while somebody is playing: on a real driver every new shader is a hitch.
// Plays events with the bot, draws a frame every fifth of a second, and lists each shader that was asked
// for after the wipe had lifted, with the thing that wanted it.
//   GAME_URL=http://localhost:4173 node tools/shadercheck.mjs [--only sprint,swim]
import { launch, open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const s = scorer();
const score = (what, ok, found) => s.check(ok, found ? `${what}\n         ${found}` : what);
const browser = await launch();
// (the crowd is drawn by three shaders that are there from the title on, and costs this check most of its time)
const { page, errors } = await open({ browser, query: "manual=1&bot=1&crowd=0", viewport: { width: 200, height: 120 } });

await page.evaluate(() => {
    const engine = window.__game.renderer.engine;
    const known = new Set();
    /** What sets a new shader apart from the most like it of those there already. */
    const apart = (key) => {
        const parts = (k) => new Set(k.split(/\n|(?=#define)/));
        const mine = parts(key);
        let best = null;
        for (const k of known) {
            if (k.slice(0, 12) !== key.slice(0, 12)) continue;
            const other = parts(k);
            const diff = [...[...mine].filter((x) => !other.has(x)).map((x) => `+${x}`), ...[...other].filter((x) => !mine.has(x)).map((x) => `-${x}`)];
            if (!best || diff.length < best.length) best = diff;
        }
        return best ? best.slice(0, 4).join(" ").replace(/#define /g, "").slice(0, 160) : "the first of its kind";
    };
    window.__fresh = () => {
        const out = [];
        for (const key of Object.keys(engine._compiledEffects)) {
            if (known.has(key)) continue;
            const news = apart(key);
            known.add(key);
            const who = new Set();
            for (const m of window.__game.scene.meshes) for (const sub of m.subMeshes ?? []) for (const w of sub._drawWrappers ?? []) if (w?.effect?._key === key) who.add(m.name);
            out.push(`${key.slice(0, 30).split(/[@+]/)[0]}: ${[...who].slice(0, 3).join(", ") || "?"} (${news})`);
        }
        return out;
    };
    window.__fresh();
    window.__draw = () => (window.__game.scene.render(), window.__fresh());
});
await page.evaluate(() => window.__draw());
score("the title is ready before it is shown", (await page.evaluate(() => window.__draw())).length === 0);

const PLAYS = [
    ...(await page.evaluate(() => window.__game.eventIds())).map((id) => ({ name: id, id })),
    { name: "sprint, at night in the rain", id: "sprint", opts: { time: "night", rain: true } },
];
let last = null;
for (const { name, id, opts } of PLAYS) {
    if (only && !only.includes(id)) continue;
    await page.evaluate(([id, opts]) => {
        const g = window.__game;
        window.__out = undefined;
        window.__before = g._event;
        g.runEvent(id, [g.playerCompetitor(), ...g.makeOpponents(7, 3)], opts ?? {}).then((o) => (window.__out = o), (e) => (window.__out = String(e)));
    }, [id, opts]);
    await page.waitForFunction(() => window.__game._event && window.__game._event !== window.__before, null, { timeout: 120000 });
    // (the game draws one picture behind the wipe before it lifts: the venue's shade is printed then)
    const loaded = await page.evaluate(() => window.__draw().length);
    const late = [];
    for (let t = 0; t < 240 && !(await page.evaluate(() => window.__out !== undefined)); t += 2) {
        const got = await page.evaluate(async () => {
            const out = [];
            for (let i = 0; i < 10; i++) {
                document.querySelector(".intro-card .bar.primary")?.click();
                await window.__game.advance(0.2, 1 / 30, false, true);
                out.push(...window.__draw());
            }
            return out;
        });
        late.push(...got.map((g) => `${t} s ${g}`));
    }
    score(`${name}: nothing compiled after the wipe (${loaded} behind it)`, late.length === 0, late.join("; "));
    last = await page.evaluate(() => window.__out && !!window.__out.rows);
    if (!last) score(`${name}: finished`, false);
    if (id === "sprint" && !opts) {
        await page.evaluate(() => {
            window.__done = false;
            window.__game.runCeremony(window.__out).then(() => (window.__done = true));
        });
        await page.waitForFunction(() => !!window.__game._ceremony, null, { timeout: 60000 });
        await page.evaluate(() => window.__draw());
        const shown = [];
        for (let t = 0; t < 40 && !(await page.evaluate(() => window.__done)); t++) shown.push(...(await page.evaluate(async () => (await window.__game.advance(0.5, 1 / 30, false, true), window.__draw()))));
        score("the ceremony: nothing compiled after the wipe", shown.length === 0, shown.join("; "));
        await page.evaluate(() => window.__game._ceremony?.skip());
        await page.waitForFunction(async () => (await window.__game.advance(0.2, 1 / 30, false), window.__done), null, { timeout: 60000 });
    }
    await page.evaluate(() => window.__game.endEvent());
}
score("no errors", errors.length === 0, errors.join("; "));
await s.done(browser);
