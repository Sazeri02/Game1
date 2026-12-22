// The player's files. The game asks for a slot by name and gets text; this keeps each one in a file of
// its own, written beside the old one and then swapped, so a power cut leaves one or the other whole.
//
//   <user data>/saves/       the career, and the copies that protect it. Steam Cloud syncs save-v1.json
//   <user data>/machine/     the window, the picture and the timing of this computer. Never synced
//   <user data>/logs/        what went wrong. Never sent
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { join } from "node:path";

const PREFIX = "podium-party-";
/** A slot's name is ours; anything else a page asks for is refused. */
const SLOT = /^podium-party-[a-z0-9-]{1,64}$/;
/** Far more than any save (a few hundred kB), far less than a disk. */
const MOST = 8 * 1024 * 1024;

const folderOf = (slot) => (slot.startsWith(`${PREFIX}save`) ? "saves" : slot === `${PREFIX}log` ? "logs" : "machine");

export class Files {
    /** @param {string} root @param {(message: string) => void} log */
    constructor(root, log) {
        this.root = root;
        this.log = log;
        for (const d of ["saves", "machine", "logs"]) mkdirSync(join(root, d), { recursive: true });
    }

    path(slot) {
        return join(this.root, folderOf(slot), `${slot.slice(PREFIX.length)}.json`);
    }

    /** Every slot there is, with its text. */
    all() {
        const slots = {};
        for (const d of ["saves", "machine", "logs"]) {
            for (const f of readdirSync(join(this.root, d))) {
                if (!f.endsWith(".json")) continue;
                const slot = PREFIX + f.slice(0, -5);
                if (!SLOT.test(slot) || folderOf(slot) !== d) continue;
                try {
                    if (statSync(join(this.root, d, f)).size <= MOST) slots[slot] = readFileSync(join(this.root, d, f), "utf8");
                } catch (e) {
                    this.log(`could not read ${f}: ${e.message}`);
                }
            }
        }
        return slots;
    }

    /** Replaces a slot's file, all or nothing. Says whether it worked. */
    write(slot, text) {
        if (!SLOT.test(slot) || typeof text !== "string" || text.length > MOST) return false;
        const to = this.path(slot);
        const beside = `${to}.new`;
        try {
            const fd = openSync(beside, "w");
            try {
                writeSync(fd, text);
                // on the disk, not just on its way there, before the old one goes
                fsyncSync(fd);
            } finally {
                closeSync(fd);
            }
            this._swap(beside, to);
            return true;
        } catch (e) {
            this.log(`could not write ${slot}: ${e.message}`);
            return false;
        }
    }

    /** A virus scanner or a sync client can hold a file for a moment: ask again before giving up. */
    _swap(from, to) {
        for (let n = 0; ; n++) {
            try {
                return renameSync(from, to);
            } catch (e) {
                if (n >= 5 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e;
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (n + 1));
            }
        }
    }

    remove(slot) {
        if (SLOT.test(slot)) rmSync(this.path(slot), { force: true });
    }

    /** A small JSON file of the shell's own (the window's place). */
    read(name) {
        const p = join(this.root, "machine", name);
        try {
            return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
        } catch {
            return null;
        }
    }

    keep(name, value) {
        const p = join(this.root, "machine", name);
        try {
            const fd = openSync(`${p}.new`, "w");
            writeSync(fd, JSON.stringify(value));
            closeSync(fd);
            this._swap(`${p}.new`, p);
        } catch (e) {
            this.log(`could not write ${name}: ${e.message}`);
        }
    }
}
