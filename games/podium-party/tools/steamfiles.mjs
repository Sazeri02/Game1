// Everything about the game that has to be told to Steam's own website, written from the game's data
// so the two cannot disagree:
//   docs/steam/steamworks.md             what to type in, page by page
//   docs/steam/achievements.vdf, .csv    names and descriptions in every language, for "upload localization"
//   docs/steam/rich-presence.vdf         what friends read under your name, in every language
//   docs/steam/achievements/*.png        256 x 256, one lit and one unlit for each
//   node tools/steamfiles.mjs [--check]
// --check writes nothing, and fails if the files are out of date.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";
import { gamedata } from "./lib/gamedata.mjs";
import { PRESENCE, STEAM } from "./lib/presence.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "docs/steam");
const { ACHIEVEMENTS, STATS, EVENT_INFOS, EVENT_ORDER, HALF_TIME, ICONS, PICTOGRAMS, eventBoard } = await gamedata("game/achievements", "game/types", "ui/icons", "platform/services");
const { DEMO_EVENTS } = await import("../scripts/demo.mjs");
const checking = process.argv.includes("--check");
mkdirSync(resolve(out, "achievements"), { recursive: true });

const q = (s) => `"${s.replace(/"/g, '\\"')}"`;
/** Everything in every language, under each of the names Steam has for it. `tokens(say, code)` is one language's lines. */
const vdf = (tokens) => `"lang"\n{\n${Object.entries(STEAM).flatMap(([code, names]) => names.map((name) => `\t${q(name)}\n\t{\n\t\t"tokens"\n\t\t{\n${tokens(say(code), code).map(([k, v]) => `\t\t\t${q(k)}\t${q(v)}`).join("\n")}\n\t\t}\n\t}`)).join("\n")}\n}\n`;
const words = Object.fromEntries(Object.keys(STEAM).map((c) => [c, c === "en" ? {} : JSON.parse(readFileSync(resolve(root, `src/text/lang/${c}.json`), "utf8"))]));
const say = (code) => (english) => {
    if (code !== "en" && !words[code][english]) throw new Error(`${code} has no word for "${english}": npm run strings`);
    return words[code][english] ?? english;
};
const csv = (rows) => `${rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n")}\n`;
const columns = Object.entries(STEAM).flatMap(([code, names]) => names.map((name) => [name, say(code)]));

const files = {
    "rich-presence.vdf": vdf((t, code) => [
        ["#Menus", PRESENCE[code][0]],
        ["#Quick", "{#Event_%event%}"],
        ["#Party", PRESENCE[code][1]],
        ["#Games", PRESENCE[code][2]],
        ["#Tour", PRESENCE[code][3]],
        ["#Circuit", PRESENCE[code][4]],
        ...EVENT_ORDER.map((id) => [`#Event_${id}`, t(EVENT_INFOS[id].name)]),
        ["#Event_halfTime", t(HALF_TIME.name)],
    ]),
    "achievements.vdf": vdf((t) => ACHIEVEMENTS.flatMap((a) => [[`${a.id}_NAME`, t(a.name)], [`${a.id}_DESC`, t(a.what)]])),
    "achievements.csv": csv([["api_name", "field", ...columns.map(([name]) => name)], ...ACHIEVEMENTS.flatMap((a) => [["name", a.name], ["description", a.what]].map(([field, text]) => [a.id, field, ...columns.map(([, t]) => t(text))]))]),
};
/** The row of a leaderboard. */
const row = (id, name) => { const b = eventBoard(id, EVENT_INFOS[id].unit === "time"); return `| \`${name(b.name)}\` | ${EVENT_INFOS[id].name} | ${b.lowest ? "Ascending" : "Descending"} | ${b.time ? "Milliseconds" : "Numeric (thousandths)"} |`; };
files["steamworks.md"] = `# What to type into Steamworks

Written by \`tools/steamfiles.mjs\` from the game's own data. Do not edit it here: change the game and
run \`npm run steam:files\`.

## Achievements (${ACHIEVEMENTS.length})

*Steamworks Settings → Stats & Achievements → Achievements.* Set by: client. None is hidden. The two
pictures for each are in \`docs/steam/achievements/\`: \`ID.png\` and \`ID-locked.png\`. The names and
descriptions can also be uploaded in one go, in all eleven languages, once the ids exist: Valve's guide
asks for a table like \`achievements.csv\`, and older pages for \`achievements.vdf\`. Download what
Steamworks has first, and if its top row is not the one in \`achievements.csv\`, tell me what it says.

| API name | Name | Description | First hour |
|---|---|---|---|
${ACHIEVEMENTS.map((a) => `| \`${a.id}\` | ${a.name} | ${a.what} | ${a.early ? "yes" : ""} |`).join("\n")}

## Stats (${STATS.length})

*Stats & Achievements → Stats.* All of type INT, set by client, increment only, default 0.

| API name | Display name |
|---|---|
${STATS.map((s) => `| \`${s.id}\` | ${s.name} |`).join("\n")}

## Leaderboards (${EVENT_ORDER.length})

*Stats & Achievements → Leaderboards.* The game makes any that are missing the first time somebody
finishes that event, so nothing has to be typed. To make them by hand, use exactly these. Writes:
client. Reads: everybody. Only marks set without an assist are sent.

| Name | Community name | Sort | Display |
|---|---|---|---|
${EVENT_ORDER.map((id) => row(id, (n) => n)).join("\n")}

## Rich presence

*Community → Rich Presence Localization.* Upload \`rich-presence.vdf\`. All eleven languages are in the one
file; where Steam has a language the game has not, it shows the English.

## Steam Cloud

*Application → Steam Cloud.* Auto-Cloud, so there is no code to it.

| Setting | Value |
|---|---|
| Byte quota per user | 20 MB |
| Files per user | 10 |
| Root | \`WinAppDataRoaming\` |
| Subdirectory | \`Podium Party/saves\` |
| Pattern | \`save-v1.json\` |
| Operating systems | Windows |
| Recursive | no |

The Steam Deck runs the Windows build through Proton, which keeps the same folder, so this covers it.
\`Podium Party/machine\` (window, resolution, graphics) is left out on purpose: it belongs to one screen.
So are the spare copies in \`saves\`, which are there to rescue that computer's own file.

## Launch options

*Installation → General.* One, Windows, 64-bit: executable \`Podium Party.exe\`, no arguments.

## Controller

*Application → Steam Input.* Template: Gamepad. The game reads pads itself and shows the right buttons
for Xbox, PlayStation, Switch and Deck. In the store questionnaire: full controller support, no
launcher, text entry by controller, no text under 12 px at 1280 × 800.

On a Steam Deck that template is the whole layout: sticks, D-pad, A B X Y, L1 R1 L2 R2, Menu and View do what
they say. The game does not need the gyro, the trackpads or the four grips behind, so leave them unbound; a
trackpad set to *Mouse* works the menus if somebody wants it. For *Your Game's Compatibility Review*, what
the reviewer looks for and where it is:

| They look for | In the game |
|---|---|
| Every part of it with the default layout | \`devicecheck\` plays the whole game on a pad alone |
| The Deck's own buttons in the pictures | L1, not LB, when Steam says this is a Deck and no other pad is plugged in |
| A keyboard when there is something to type | Steam's own, over the athlete's name; the game's own if Steam's does not come |
| 1280 × 800 without setting anything | full screen at first launch, and a picture preset of its own |
| Text that can be read | nothing under 12 px, in any language |
| Sleep and wake | an event that was under way waits, with a word of welcome |

## The demo

On Steam a demo is an app of its own, with its own number, depot and builds, made from the full game's
page: *All Associated Packages, DLC, Demos and Tools → Add Demo*. Put its number in \`demoAppId\` in
\`desktop/steam.config.json\`, next to the game's own. \`npm run demo\` packages it into
\`desktop/out/demo-win32-x64\`; it is uploaded the same way as the game (\`desktop/steampipe/README.md\`).

| Setting | Value |
|---|---|
| Launch option | \`Podium Party Demo.exe\`, Windows, 64-bit, no arguments |
| Achievements | none: it never reports any. What was earned is handed over when the save is carried across |
| Rich presence | the same \`rich-presence.vdf\` |
| Steam Cloud | root \`WinAppDataRoaming\`, subdirectory \`Podium Party Demo/saves\`, pattern \`save-demo-v1.json\` |
| Shared cloud app ID (on the demo) | the full game's number |

For the save to follow somebody to a second computer, add that same demo path to the **full game's**
Auto-Cloud list as well. Valve says a demo's shared cloud does not sync until the full game is out. On
one computer none of this matters: the full game looks in the demo's folder.

Its marks go on boards of its own, on the demo's own app:

| Name | Community name | Sort | Display |
|---|---|---|---|
${DEMO_EVENTS.map((id) => row(id, (n) => n.replace(/^best_/, "demo_"))).join("\n")}
`;

// ---- pictures
const SKY = { lit: ["#ffce48", "#211c34"], dark: ["#6d6880", "#2b2740"] };
const BANDS = { lit: ["#ee492c", "#f88c31", "#ffce48", "#32afa1", "#3365cb"], dark: ["#57526b", "#4d4861", "#443f57", "#3b364d", "#322d44"] };
const picture = (a, how) => {
    const [back, ink] = SKY[how];
    const art = ICONS[a.mark] ?? PICTOGRAMS[a.mark];
    if (!art) throw new Error(`${a.id} has no picture: ${a.mark}`);
    const bands = BANDS[how].map((c, i) => `<i style="background:${c};top:${198 + i * 10}px"></i>`).join("");
    return `<style>*{margin:0;box-sizing:border-box}body{width:256px;height:256px;background:${back};color:${ink};overflow:hidden;position:relative}
        i{position:absolute;left:0;right:0;height:10px}b{position:absolute;left:48px;top:20px;width:160px;height:160px}b svg{width:160px;height:160px;display:block;overflow:visible}
        u{position:absolute;inset:0;border:8px solid ${how === "lit" ? "#211c34" : "#1c1829"}}s{position:absolute;left:0;right:0;top:190px;height:8px;background:${how === "lit" ? "#211c34" : "#1c1829"}}</style><b>${art}</b><s></s>${bands}<u></u>`;
};

let stale = 0;
for (const [name, text] of Object.entries(files)) {
    const file = resolve(out, name);
    const same = existsSync(file) && readFileSync(file, "utf8") === text;
    if (checking) (same || (console.log(`  FAIL ${name} is out of date: npm run steam:files`), stale++));
    else writeFileSync(file, text);
}
if (checking) {
    for (const a of ACHIEVEMENTS) for (const s of ["", "-locked"]) if (!existsSync(resolve(out, `achievements/${a.id}${s}.png`))) (console.log(`  FAIL ${a.id}${s} has no picture`), stale++);
    if (!stale) console.log("  ok   what Steam is told is what the game does");
    process.exit(stale ? 1 : 0);
}
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
for (const a of ACHIEVEMENTS) {
    for (const [how, tail] of [["lit", ""], ["dark", "-locked"]]) {
        await page.setContent(picture(a, how));
        await page.screenshot({ path: resolve(out, `achievements/${a.id}${tail}.png`) });
    }
}
await browser.close();
console.log(`docs/steam: ${ACHIEVEMENTS.length} achievements, ${STATS.length} stats, ${EVENT_ORDER.length} leaderboards, rich presence`);
