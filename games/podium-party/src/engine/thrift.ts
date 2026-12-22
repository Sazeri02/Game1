import type { Mesh, ShadowGenerator } from "./babylon";

/**
 * Fewer triangles where nobody can tell. A figure close to the camera is worth every one of its
 * triangles; at the far side of the track, or as a shadow on the ground, a tenth of them make the same
 * picture. The simpler shapes are further lists of indices over the very same vertices, kept behind
 * the full one in the same buffer: no second mesh, no second draw, nothing to keep in step.
 */

/** 0 everything, 1 a small figure, 2 a shadow. */
export type Thrift = 0 | 1 | 2;
/** Corners closer together than this are one corner (metres), at each level. */
const CELL = [0, 0.017, 0.03] as const;
/** Smaller things than this many triangles are left as they are. */
const WORTH = 1500;

interface Lists {
    from: number[];
    count: number[];
}
const lists = new WeakMap<Mesh, Lists>();

/**
 * Keeps one vertex for each little cube of space that faces one way. What is left standing on fewer
 * than three of them is not a triangle any more.
 */
function simpler(positions: ArrayLike<number>, normals: ArrayLike<number>, indices: ArrayLike<number>, cell: number): number[] {
    const kept = new Map<string, number>();
    const stand = new Uint32Array(positions.length / 3);
    for (let v = 0; v < stand.length; v++) {
        const k = v * 3;
        const x = Math.abs(normals[k]);
        const y = Math.abs(normals[k + 1]);
        const z = Math.abs(normals[k + 2]);
        const axis = x > y && x > z ? 0 : y > z ? 1 : 2;
        const side = normals[k + axis] > 0 ? axis : axis + 3;
        const key = `${Math.floor(positions[k] / cell)} ${Math.floor(positions[k + 1] / cell)} ${Math.floor(positions[k + 2] / cell)} ${side}`;
        const first = kept.get(key);
        stand[v] = first ?? v;
        if (first === undefined) kept.set(key, v);
    }
    const out: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
        const a = stand[indices[i]];
        const b = stand[indices[i + 1]];
        const c = stand[indices[i + 2]];
        if (a !== b && b !== c && c !== a) out.push(a, b, c);
    }
    return out;
}

/** Works out a mesh's simpler shapes (once, when it is made). */
export function prepare(mesh: Mesh): void {
    const full = mesh.getIndices();
    const positions = mesh.getVerticesData("position");
    const normals = mesh.getVerticesData("normal");
    if (!full || !positions || !normals || full.length < WORTH * 3 || lists.has(mesh)) return;
    const l: Lists = { from: [0], count: [full.length] };
    const all: number[][] = [];
    let at = full.length;
    for (const cell of CELL.slice(1)) {
        const less = simpler(positions, normals, full, cell);
        all.push(less);
        l.from.push(at);
        l.count.push(less.length);
        at += less.length;
    }
    const joined = new Uint32Array(at);
    joined.set(full);
    all.forEach((less, k) => joined.set(less, l.from[k + 1]));
    mesh.setIndices(joined, positions.length / 3);
    lists.set(mesh, l);
    draw(mesh, 0);
}

/** Which of its shapes a mesh is drawn as from now on. */
export function draw(mesh: Mesh, level: Thrift): void {
    const l = lists.get(mesh);
    if (!l) return;
    const sub = mesh.subMeshes[0];
    sub.indexStart = l.from[level];
    sub.indexCount = l.count[level];
    // (part of a buffer has a box of its own; these are all the same figure)
    sub.setBoundingInfo(mesh.getBoundingInfo());
}

/** Shadows are drawn from the simplest shape, whatever is on screen. */
export function thriftyShadows(shadows: ShadowGenerator): void {
    const was = { start: 0, count: 0 };
    shadows.onBeforeShadowMapRenderMeshObservable.add((mesh) => {
        const sub = mesh.subMeshes[0];
        was.start = sub.indexStart;
        was.count = sub.indexCount;
        draw(mesh, 2);
    });
    shadows.onAfterShadowMapRenderMeshObservable.add((mesh) => {
        const sub = mesh.subMeshes[0];
        sub.indexStart = was.start;
        sub.indexCount = was.count;
    });
}
