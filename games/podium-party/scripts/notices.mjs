// THIRD_PARTY_NOTICES, written from what actually ships: the build hands over the list of source files
// that ended up in the bundle, and each package among them brings its licence along. Nothing here is
// a list kept by hand, except how to say thank you.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(here, "../..");
const LICENCE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;

/** The licence text that came with a package. */
export function licenceIn(dir) {
    const file = readdirSync(dir).find((f) => LICENCE.test(f));
    return file ? readFileSync(join(dir, file), "utf8").trim() : null;
}

/** A package's entry: what it is, whose it is, and its licence. Throws if it came without one. */
export function packageNotice(dir, note = "") {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const text = licenceIn(dir);
    if (!text) throw new Error(`${pkg.name} has no licence file: find out what it may be used for before shipping it`);
    return { name: pkg.name, version: pkg.version, licence: pkg.license ?? "see below", home: pkg.homepage ?? pkg.repository?.url?.replace(/^git\+/, "") ?? "", note, text };
}

/** Comments in the engine's own files that credit somebody else, each once. */
function creditsIn(file, into) {
    const source = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    for (const [block] of source.matchAll(/^[ \t]*\/\/.*\n(?:[ \t]*(?:\/\/.*)?\n)*|\/\*[\s\S]*?\*\//gm)) {
        if (!/copyright \(c\)|\((mit|bsd|apache)[^)]*licen[cs]e\)|licensed under/i.test(block)) continue;
        const text = block.replace(/^[ \t]*(\/\/[ \t]?)+|^\/\*+|\*+\/$|^[ \t]*\*[ \t]?/gm, "").trim();
        into.set(text.replace(/\W+/g, " "), text);
    }
}

/** Everything in a bundle that is not ours, from the ids of its modules. */
export function shipped(ids) {
    const found = new Map();
    const inside = new Map();
    for (const id of ids) {
        const file = id.replace(/^\0/, "").split("?")[0];
        if (file.startsWith(join(repo, "packages") + sep)) {
            if (!found.has("babylon")) {
                const { version } = JSON.parse(readFileSync(join(repo, "packages/public/umd/babylonjs/package.json"), "utf8"));
                found.set("babylon", {
                    name: "Babylon.js",
                    version: version ?? "",
                    licence: "Apache-2.0",
                    home: "https://www.babylonjs.com",
                    note: `${readFileSync(join(repo, "NOTICE.md"), "utf8").trim().replace(/\s*\n\s*/g, ". ")}. Compiled from source from a fork of the Babylon.js repository; some of its files may have been changed.`,
                    text: readFileSync(join(repo, "license.md"), "utf8").trim(),
                });
            }
            if (/\.[tj]s$/.test(file)) creditsIn(file, inside);
            continue;
        }
        const at = file.lastIndexOf(`${sep}node_modules${sep}`);
        if (at < 0) continue;
        const [scope, name] = file.slice(at + 14).split(sep);
        const pkg = scope.startsWith("@") ? `${scope}/${name}` : scope;
        if (!found.has(pkg)) found.set(pkg, packageNotice(join(file.slice(0, at), "node_modules", pkg)));
    }
    if (inside.size) {
        found.set("babylon-inside", { name: "Code inside Babylon.js", version: "", licence: "as below", home: "", note: "Parts of the engine that came from elsewhere, with the words that came with them.", text: [...inside.values()].join(`\n\n${"-".repeat(40)}\n\n`) });
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const RULE = "=".repeat(78);
const wrap = (text, width = 78) => text.split("\n").flatMap((line) => {
    if (line.length <= width) return [line];
    const out = [""];
    for (const word of line.split(" ")) {
        if (out.at(-1) && out.at(-1).length + word.length + 1 > width) out.push("");
        out[out.length - 1] += (out.at(-1) ? " " : "") + word;
    }
    return out;
}).join("\n");

export function noticeText(entries, tail = "") {
    const list = entries.map((e) => `  ${e.name}${e.version ? ` ${e.version}` : ""}  (${e.licence})${e.home ? `\n      ${e.home}` : ""}`).join("\n");
    const body = entries.map((e) => `${RULE}\n${e.name}${e.version ? ` ${e.version}` : ""}\n${e.licence}\n${RULE}\n${e.note ? `\n${wrap(e.note)}\n` : ""}\n${wrap(e.text)}\n`).join("\n");
    return `PODIUM PARTY: SUMMER GAMES\nThird-party notices\n\nPodium Party is built with the work of other people, and we are grateful for it.\nThis file lists what is in this copy of the game, and the licence each part came with.\n\n${list}\n${tail ? `\n${wrap(tail)}\n` : ""}\n${body}`;
}

/** Vite plugin: writes the file beside the bundle it describes. */
export function notices() {
    return {
        name: "third-party-notices",
        apply: "build",
        generateBundle(_options, bundle) {
            const ids = new Set();
            for (const item of Object.values(bundle)) {
                if (item.type === "chunk") for (const [id, m] of Object.entries(item.modules)) (m.renderedLength > 0 || /\.css/.test(id)) && ids.add(id);
                // fonts and pictures arrive as files, not modules
                else for (const id of item.originalFileNames ?? []) ids.add(resolve(here, id));
            }
            for (const id of this.getModuleIds()) if (/\.css(\?|$)/.test(id)) ids.add(id);
            const entries = shipped(ids);
            this.emitFile({ type: "asset", fileName: "THIRD_PARTY_NOTICES.txt", source: noticeText(entries) });
            this.emitFile({ type: "asset", fileName: "notices.json", source: JSON.stringify(entries.map(({ name, version, licence, home }) => ({ name, version, licence, home }))) });
        },
    };
}
