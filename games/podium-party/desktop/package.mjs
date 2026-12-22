// Builds the game people install: the web build, wrapped in Electron, for Windows (what Steam sells)
// and for Linux (what the checks can start here; the Steam Deck runs the Windows one through Proton).
//   node desktop/package.mjs                         Windows x64, release
//   node desktop/package.mjs --platform linux --channel test
//   node desktop/package.mjs --edition demo          the demo, a program of its own
//   node desktop/package.mjs --no-build              reuse dist / dist-test as they are
// The same sources give the same files: manifest.json lists every one with its SHA-256.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createPackageWithOptions, getRawHeader } from "@electron/asar";
import { FuseV1Options, FuseVersion, flipFuses } from "@electron/fuses";
import { downloadArtifact } from "@electron/get";
import extract from "@electron-internal/extract-zip";
import * as ResEdit from "resedit";
import { noticeText, packageNotice } from "../scripts/notices.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, "..");
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const platform = opt("platform", "win32");
const channel = opt("channel", "release");
const arch = "x64";
const demo = opt("edition", "full") === "demo";
const NAME = demo ? "Podium Party Demo" : "Podium Party";
const { version } = JSON.parse(readFileSync(join(game, "package.json"), "utf8"));
const lock = JSON.parse(readFileSync(join(here, "package-lock.json"), "utf8")).packages;
const electron = lock["node_modules/electron"].version;
const out = resolve(opt("out", join(here, "out", `${demo ? "demo-" : ""}${platform}-${arch}${channel === "release" ? "" : `-${channel}`}`)));
const stage = join(here, "out", `stage-${demo ? "demo-" : ""}${platform}-${channel}`);
const cache = join(here, "out", "cache");
const say = (m) => console.log(`  ${m}`);
if (!["win32", "linux"].includes(platform) || !["release", "test"].includes(channel)) throw new Error("--platform win32|linux, --channel release|test");
mkdirSync(cache, { recursive: true });

// ---- the game itself
const web = join(game, `dist${demo ? "-demo" : ""}${channel === "test" ? "-test" : ""}`);
if (!args.includes("--no-build")) execFileSync("npm", ["run", `build${demo ? ":demo" : ""}${channel === "test" ? ":test" : ""}`], { cwd: game, stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32" });
if (!existsSync(join(web, "index.html"))) throw new Error(`${web} has not been built`);

// ---- what goes in the package, and nothing else
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const f of ["main.mjs", "bridge.cjs", "files.mjs", "log.mjs", "page.mjs", "window.mjs", "films.mjs", "steam", "steam.config.json"]) cpSync(join(here, f), join(stage, f), { recursive: true });
if (channel === "release") rmSync(join(stage, "steam/mock.mjs"));
cpSync(web, join(stage, "game"), { recursive: true });
cpSync(join(here, "art/icon.png"), join(stage, "icon.png"));
const config = JSON.parse(readFileSync(join(here, "steam.config.json"), "utf8"));
const store = config.appId ? `https://store.steampowered.com/app/${config.appId}/` : "https://store.steampowered.com/search/?term=Podium%20Party";
const { feedback } = JSON.parse(readFileSync(join(game, "demo.config.json"), "utf8"));
writeFileSync(join(stage, "build.json"), JSON.stringify({ channel, version, ...(demo ? { demo, store, feedback } : {}) }));
// (the demo has an app number of its own, and has to know the full game's to show its page)
writeFileSync(join(stage, "steam.config.json"), JSON.stringify({ appId: demo ? config.demoAppId : config.appId, fullAppId: config.appId, overlay: config.overlay }));
writeFileSync(join(stage, "package.json"), JSON.stringify({ name: demo ? "podium-party-demo" : "podium-party", productName: NAME, version, type: "module", main: "main.mjs" }, null, 1));

/** The parts of the Steam library a running game needs: no sources, no build tools, no other platforms. */
const native = `@koromix/koffi-${platform}-${arch}`;
const nativeDir = await fetched(native);
const parts = [
    [join(here, "node_modules/steamworks-ffi-node"), "steamworks-ffi-node", (f) => /^(package\.json|LICENSE)$/.test(f) || (f.startsWith("dist") && !/\.(map|d\.ts)$/.test(f))],
    [join(here, "node_modules/koffi"), "koffi", (f) => /^(package\.json|LICENSE\.txt|index\.c?js|indirect\.c?js|src|src.koffi|src.koffi.[^/\\]+\.c?js|src.koffi.src.static\.c?js)$/.test(f)],
    [nativeDir, native, (f) => !/^musl/.test(f) && !/\.(map|md)$/.test(f)],
];
for (const [from, name, want] of parts) cpSync(from, join(stage, "node_modules", name), { recursive: true, filter: (src) => { const f = relative(from, src); return !f || statSync(src).isDirectory() ? !/^(musl|prebuilds|docs|doc|vendor|lib|scripts|src.koffi.src.(?!static))/.test(f) : want(f); } });

/** A package from the lock file that npm would not install on this machine, checked against its hash. */
async function fetched(name) {
    const entry = lock[`node_modules/${name}`];
    const installed = join(here, "node_modules", name);
    if (existsSync(installed)) return installed;
    const dir = join(cache, `${name.replace("/", "-")}-${entry.version}`);
    if (existsSync(join(dir, "package.json"))) return dir;
    const res = await fetch(entry.resolved);
    if (!res.ok) throw new Error(`${entry.resolved}: ${res.status}`);
    const tgz = Buffer.from(await res.arrayBuffer());
    const [algorithm, want] = entry.integrity.split(/-(.*)/);
    if (createHash(algorithm).update(tgz).digest("base64") !== want) throw new Error(`${name} is not the file the lock file names`);
    const file = `${dir}.tgz`;
    writeFileSync(file, tgz);
    mkdirSync(dir, { recursive: true });
    execFileSync("tar", ["-xzf", file, "-C", dir, "--strip-components=1"]);
    return dir;
}

// ---- Electron, as its makers built it, checked against their list
const zip = await downloadArtifact({ version: electron, artifactName: "electron", platform, arch, cacheRoot: join(cache, "electron"), checksums: JSON.parse(readFileSync(join(here, "node_modules/electron/checksums.json"), "utf8")) });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await extract(zip, { dir: out });
rmSync(join(out, "resources/default_app.asar"), { force: true });
// the game brings its own words, so Chromium's 200-odd files of menus in other languages can stay behind
for (const f of readdirSync(join(out, "locales"))) if (!/^en-(US|GB)\.pak/.test(f)) rmSync(join(out, "locales", f));

// ---- every licence, from what is in the box
const bundled = JSON.parse(readFileSync(join(web, "notices.json"), "utf8"));
const webNotices = readFileSync(join(web, "THIRD_PARTY_NOTICES.txt"), "utf8");
const shell = [
    { name: "Electron", version: electron, licence: "MIT", home: "https://www.electronjs.org", note: "Electron contains Chromium, Node.js and FFmpeg. Their licences, and those of everything inside them, are in LICENSES.chromium.html beside this file. FFmpeg is the separate library file ffmpeg.dll (libffmpeg.so), used under the LGPL 2.1; you may replace it with your own build.", text: readFileSync(join(out, "LICENSE"), "utf8").trim() },
    packageNotice(join(here, "node_modules/steamworks-ffi-node")),
    packageNotice(join(here, "node_modules/koffi")),
];
const notices = `${noticeText(shell)}\n\n${webNotices.slice(webNotices.indexOf("  @") > 0 ? webNotices.indexOf("=====") : 0)}`.replace(/\n\n={5}/, `\n\nAnd in the game itself:\n\n${bundled.map((b) => `  ${b.name} ${b.version}  (${b.licence})`).join("\n")}\n\n=====`);
writeFileSync(join(stage, "game/THIRD_PARTY_NOTICES.txt"), notices);
writeFileSync(join(stage, "game/notices.json"), JSON.stringify([...shell.map(({ name, version, licence, home }) => ({ name, version, licence, home })), ...bundled]));
writeFileSync(join(out, "THIRD_PARTY_NOTICES.txt"), notices);
renameSync(join(out, "LICENSE"), join(out, "LICENSE.electron.txt"));

// ---- one sealed file for the game, with the native code beside it
const asar = join(out, "resources/app.asar");
await createPackageWithOptions(stage, asar, { unpack: "**/*.node" });

// Valve's own library is Valve's to hand out: it is copied in from the Steamworks SDK if you have put it there
const sdk = join(here, "steamworks/redistributable_bin");
if (existsSync(sdk)) {
    const lib = platform === "win32" ? "win64/steam_api64.dll" : "linux64/libsteam_api.so";
    if (existsSync(join(sdk, lib))) {
        mkdirSync(dirname(join(out, "resources/steamworks/redistributable_bin", lib)), { recursive: true });
        cpSync(join(sdk, lib), join(out, "resources/steamworks/redistributable_bin", lib));
        say("Steam's library: included");
    }
} else say("Steam's library: not here (desktop/steamworks is empty), so this build plays without Steam");

// ---- the program: its name, its icon, its version, and the seal on the game
const exe = join(out, platform === "win32" ? `${NAME}.exe` : demo ? "podium-party-demo" : "podium-party");
renameSync(join(out, platform === "win32" ? "electron.exe" : "electron"), exe);
if (platform === "win32") {
    const pe = ResEdit.NtExecutable.from(readFileSync(exe));
    const res = ResEdit.NtExecutableResource.from(pe);
    const icon = ResEdit.Data.IconFile.from(readFileSync(join(here, "art/icon.ico")));
    const old = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0];
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, old?.id ?? 1, old?.lang ?? 1033, icon.icons.map((i) => i.data));
    const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
    const [a, b, c] = version.split(".").map(Number);
    info.setFileVersion(a, b, c, 0, 1033);
    info.setProductVersion(a, b, c, 0, 1033);
    info.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: `${NAME}: Summer Games`, ProductName: NAME, InternalName: NAME, OriginalFilename: `${NAME}.exe`, CompanyName: "", LegalCopyright: "" });
    info.outputToResourceEntries(res.entries);
    // Electron refuses to start if app.asar is not the file named here
    const header = createHash("sha256").update(getRawHeader(asar).headerString).digest("hex");
    res.entries.push({ type: "INTEGRITY", id: "ELECTRONASAR", lang: 1033, codepage: 1200, bin: new TextEncoder().encode(JSON.stringify([{ file: "resources\\app.asar", alg: "SHA256", value: header }])).buffer });
    res.outputResource(pe);
    writeFileSync(exe, Buffer.from(pe.generate()));
}
// what a stranger could otherwise ask of the program: to be Node, to take a debugger, to run another app
await flipFuses(exe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: platform === "win32",
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
});

// ---- the list
const files = [];
const walk = (d) => {
    for (const f of readdirSync(d).sort()) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else files.push([relative(out, p).split(sep).join("/"), statSync(p).size, createHash("sha256").update(readFileSync(p)).digest("hex")]);
    }
};
walk(out);
const bytes = files.reduce((n, f) => n + f[1], 0);
const whole = createHash("sha256").update(files.map((f) => `${f[2]}  ${f[0]}`).join("\n")).digest("hex");
writeFileSync(join(here, "out", `manifest-${demo ? "demo-" : ""}${platform}-${channel}.json`), JSON.stringify({ name: NAME, version, channel, platform, arch, electron, bytes, sha256: whole, files: Object.fromEntries(files.map(([f, size, sha256]) => [f, { size, sha256 }])) }, null, 1));
say(`${NAME} ${version} (${channel}) for ${platform}-${arch}: ${files.length} files, ${(bytes / 1048576).toFixed(0)} MB, ${whole.slice(0, 16)}`);
say(relative(process.cwd(), exe));
