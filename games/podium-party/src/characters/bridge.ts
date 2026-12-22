/**
 * Authored character -> Babylon.js.
 *
 * Turns the tree of kit Parts the character factory (./chibiFactory.ts) builds into Babylon
 * nodes: a Part with geometry becomes a Mesh (positions, normals, vertex colours, indices) with
 * its toon material, any other Part a TransformNode, with the same transforms.
 *
 * The scene runs right-handed (scene.useRightHandedSystem = true), like the authored data, so
 * positions, quaternions and scales map 1:1. Only the triangle winding differs (see
 * toVertexData).
 */
import { Color3, Mesh, TransformNode, VertexData, type Material, type Scene } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import type { Geo, Part, PartMaterial } from "./kit";

export interface BridgeOptions {
    /** Prefix for created node names (helps debugging in the inspector). */
    prefix?: string;
    /** Outline settings for meshes flagged with userData.outline. */
    outlineWidth?: number;
    outlineColor?: Color3;
}

export interface BridgeResult {
    root: TransformNode;
    /** Every converted node by its authored name (first match wins). */
    nodes: Map<string, TransformNode>;
    meshes: Mesh[];
}

function convertMaterial(scene: Scene, m: PartMaterial): Material {
    switch (m.kind) {
        case "unlit":
            return toonMaterial(scene, "bridge-unlit", { color: m.color.clone(), unlit: true });
        case "skin":
            return toonMaterial(scene, "bridge-skin", { color: new Color3(1, 1, 1), character: true, halftone: 0.12, rim: 0.12, threshold: 0.2, skin: true });
        case "vc":
            return toonMaterial(scene, "bridge-vc", { color: new Color3(1, 1, 1), character: true, halftone: 0.4, rim: 0.14, threshold: 0.2 });
        case "flat":
            // painted-on face details: flat ink, no dots
            return toonMaterial(scene, "bridge-flat", { color: m.color.clone(), rim: 0, character: true, halftone: 0 });
    }
}

function toVertexData(geo: Geo): VertexData {
    const vd = new VertexData();
    vd.positions = geo.positions.slice();
    vd.normals = (geo.normals ?? geo.clone().computeVertexNormals().normals!).slice();
    const color = geo.colors;
    if (color) {
        const count = geo.count;
        const rgba = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            rgba[i * 4] = color[i * 3];
            rgba[i * 4 + 1] = color[i * 3 + 1];
            rgba[i * 4 + 2] = color[i * 3 + 2];
            rgba[i * 4 + 3] = 1;
        }
        vd.colors = rgba;
    }
    // The authored front faces are counter-clockwise; Babylon keeps its triangles clockwise in
    // both handedness modes (it flips the cull state instead), so swap each triangle's winding.
    const src = geo.index;
    const count = src ? src.length : geo.count;
    const idx = new Uint32Array(count);
    for (let i = 0; i < count; i += 3) {
        idx[i] = src ? src[i] : i;
        idx[i + 1] = src ? src[i + 2] : i + 2;
        idx[i + 2] = src ? src[i + 1] : i + 1;
    }
    vd.indices = idx;
    return vd;
}

/** Converts `part` (and its children) into Babylon nodes parented under `parent`. */
export function partsToBabylon(part: Part, scene: Scene, opts: BridgeOptions = {}, parent: TransformNode | null = null): BridgeResult {
    const nodes = new Map<string, TransformNode>();
    const meshes: Mesh[] = [];
    const prefix = opts.prefix ?? "";

    const visit = (o: Part, babylonParent: TransformNode | null): TransformNode => {
        let node: TransformNode;
        if (o.geo && o.material) {
            const mesh = new Mesh(prefix + (o.name || "mesh"), scene);
            toVertexData(o.geo).applyToMesh(mesh, false);
            mesh.material = convertMaterial(scene, o.material);
            if (o.userData.outline) {
                mesh.outlineWidth = opts.outlineWidth ?? 0.005;
                mesh.outlineColor = opts.outlineColor ?? new Color3(0.13, 0.09, 0.12);
            }
            mesh.isPickable = false;
            // painted-on face details (eyes, brows, mouths) sit on the head: no ink of their own
            const decal = o.material.kind === "flat" || o.material.kind === "unlit";
            mesh.metadata = { bridged: true, noInk: decal, ...o.userData };
            if (o.userData.outline) mesh.metadata.hull = true;
            meshes.push(mesh);
            node = mesh;
        } else {
            node = new TransformNode(prefix + (o.name || "node"), scene);
        }
        node.position.copyFrom(o.position);
        node.rotationQuaternion = o.rotationQuaternion.clone();
        node.scaling.copyFrom(o.scaling);
        node.setEnabled(o.visible);
        if (babylonParent) {
            node.parent = babylonParent;
        }
        if (o.name && !nodes.has(o.name)) {
            nodes.set(o.name, node);
        }
        for (const child of o.children) {
            visit(child, node);
        }
        return node;
    };

    const root = visit(part, parent);
    return { root, nodes, meshes };
}
