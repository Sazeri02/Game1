import assert from "node:assert/strict";
import { test } from "node:test";
import { simpler } from "../src/engine/thrift";

/** A closed tube standing on end with a picture wrapped once round it. The two ends of the picture meet at x = 0, a hair apart. */
function tube(around = 120, up = 60) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (let j = 0; j <= up; j++)
        for (let i = 0; i <= around; i++) {
            const a = (i / around) * Math.PI * 2;
            positions.push(Math.sin(a) * 0.2, (j / up) * 0.4, Math.cos(a) * 0.2);
            normals.push(Math.sin(a), 0, Math.cos(a));
            uvs.push(i / around, j / up);
        }
    const n = around + 1;
    for (let j = 0; j < up; j++) for (let i = 0; i < around; i++) indices.push(j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i, j * n + i + 1, (j + 1) * n + i + 1);
    return { positions, normals, uvs, indices };
}

/** Sides of triangles with nothing on the other side of them, by where they are. */
function open(positions: number[], indices: number[]): number {
    const at = (v: number) => [0, 1, 2].map((k) => Math.round(positions[v * 3 + k] * 1e5) + 0).join();
    const sides = new Map<string, number>();
    for (let i = 0; i < indices.length; i += 3)
        for (let k = 0; k < 3; k++) {
            const key = [at(indices[i + k]), at(indices[i + ((k + 1) % 3)])].sort().join("|");
            sides.set(key, (sides.get(key) ?? 0) + 1);
        }
    let n = 0;
    for (const [key, count] of sides) {
        const ys = key.split("|").map((p) => Number(p.split(",")[1]));
        // the two rims are open to begin with
        if (count % 2 && !(ys[0] === ys[1] && (ys[0] === 0 || ys[0] >= 37000))) n++;
    }
    return n;
}

test("a small figure is made of fewer triangles, and does not come open down the middle", () => {
    const { positions, normals, uvs, indices } = tube();
    assert.equal(open(positions, indices), 0);
    for (const cell of [0.017, 0.03]) {
        const less = simpler(positions, normals, indices, cell, uvs);
        assert.ok(less.length < indices.length * 0.8 && less.length > 100, `${less.length} of ${indices.length}`);
        assert.equal(open(positions, less), 0, `cells of ${cell}`);
    }
});

test("nor is the whole picture squeezed into one triangle of it", () => {
    const { positions, normals, uvs, indices } = tube();
    const less = simpler(positions, normals, indices, 0.03, uvs);
    for (let i = 0; i < less.length; i += 3) {
        const u = [0, 1, 2].map((k) => uvs[less[i + k] * 2]);
        assert.ok(Math.max(...u) - Math.min(...u) < 0.4, `triangle ${i / 3} runs from ${Math.min(...u)} to ${Math.max(...u)}`);
    }
});
