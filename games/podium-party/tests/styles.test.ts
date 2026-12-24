import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

test("no stylesheet measures the window behind the interface scale's back", () => {
    // 1vw in a stylesheet is a hundredth of the window, not of the interface: on a television, where the
    // interface is drawn larger, it runs off the page. var(--vw) is the one to use (ui/scale.ts).
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
    assert.ok(files.length > 10);
    for (const f of files)
        for (const [i, line] of readFileSync(`src/${f}`, "utf8").split("\n").entries()) {
            if (/^\s*--v(w|h|min|max):/.test(line)) continue;
            assert.ok(!/[\d.](vw|vh|vmin|vmax|dvh|svh)\b/.test(line), `src/${f}:${i + 1}: ${line.trim()}`);
        }
});
