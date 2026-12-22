// The shell's own notebook: what started, what broke. It stays in the logs folder; nothing is sent.
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const MOST = 512 * 1024;

export class Log {
    constructor(root) {
        mkdirSync(join(root, "logs"), { recursive: true });
        this.file = join(root, "logs", "desktop.log");
        this.recent = [];
        try {
            // one old notebook is kept
            if (existsSync(this.file) && statSync(this.file).size > MOST) renameSync(this.file, join(root, "logs", "desktop.previous.log"));
        } catch {
            // it will simply go on growing until next time
        }
    }

    write = (message) => {
        const line = `${new Date().toISOString()}  ${String(message).replace(/\s*\n\s*/g, "\n    ")}`;
        this.recent.push(line);
        if (this.recent.length > 200) this.recent.shift();
        try {
            appendFileSync(this.file, `${line}\n`);
        } catch {
            // still in memory, for "Copy details"
        }
    };
}
