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

/** Two corners of a picture further apart than this are not neighbours in it. */
const APART = 0.25;

/**
 * Keeps one place for each little cube of space that faces one way. What is left standing on fewer than
 * three of them is not a triangle any more.
 *
 * It is places that are chosen, not corners. A shape is often closed up along a line where every corner
 * exists twice (a face has one down the middle): both sides have to settle on the same place or the line
 * opens, and each on its own copy, or the whole picture is squeezed into the last strip of triangles.
 */
export function simpler(positions: ArrayLike<number>, normals: ArrayLike<number>, indices: ArrayLike<number>, cell: number, uvs?: ArrayLike<number> | null): number[] {
    const total = positions.length / 3;
    /** the corners standing at each place */
    const places: number[][] = [];
    const placeOf = new Uint32Array(total);
    const known = new Map<string, number>();
    const snap = (v: number) => Math.round(v * 1e5) + 0;
    for (let v = 0; v < total; v++) {
        const key = `${snap(positions[v * 3])} ${snap(positions[v * 3 + 1])} ${snap(positions[v * 3 + 2])}`;
        let p = known.get(key);
        if (p === undefined) known.set(key, (p = places.push([]) - 1));
        places[p].push(v);
        placeOf[v] = p;
    }
    const far = (a: number, b: number) => (uvs ? Math.abs(uvs[a * 2] - uvs[b * 2]) + Math.abs(uvs[a * 2 + 1] - uvs[b * 2 + 1]) : 0);
    /** where the two ends of a picture meet */
    const seam = places.map((vs) => vs.some((v) => far(v, vs[0]) > APART));
    const cubes = places.map((vs) => {
        const n = [0, 1, 2].map((k) => vs.reduce((sum, v) => sum + normals[v * 3 + k], 0));
        const axis = [0, 1, 2].reduce((best, k) => (Math.abs(n[k]) > Math.abs(n[best]) ? k : best), 0);
        const [x, y, z] = [0, 1, 2].map((k) => Math.floor((snap(positions[vs[0] * 3 + k]) * 1e-5 + 1e-7) / cell));
        return `${x} ${y} ${z} ${n[axis] > 0 ? axis : axis + 3}`;
    });
    const joined = new Set(cubes.filter((_, p) => seam[p]));
    // away from a seam, parts of the picture that are not neighbours are not neighbours here either
    const keys = cubes.map((c, p) => (!uvs || joined.has(c) ? c : `${c} ${Math.round(uvs[places[p][0] * 2] * 3)} ${Math.round(uvs[places[p][0] * 2 + 1] * 3)}`));
    const kept = new Map<string, number>();
    keys.forEach((key, p) => {
        const first = kept.get(key);
        if (first === undefined || (seam[p] && !seam[first])) kept.set(key, p);
    });
    const stand = new Uint32Array(total);
    for (let v = 0; v < total; v++) {
        const copies = places[kept.get(keys[placeOf[v]])!];
        stand[v] = copies.reduce((best, c) => (far(v, c) < far(v, best) ? c : best), copies[0]);
    }
    const out: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [stand[indices[i]], stand[indices[i + 1]], stand[indices[i + 2]]];
        const [p, q, r] = [placeOf[a], placeOf[b], placeOf[c]];
        if (p !== q && q !== r && r !== p) out.push(a, b, c);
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
        // (a shadow has no picture on it)
        const less = simpler(positions, normals, full, cell, cell === CELL[1] ? mesh.getVerticesData("uv") : null);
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
