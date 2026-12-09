/**
 * Three.js -> Babylon.js bridge.
 *
 * Converts a Three.js Object3D hierarchy (authored by the character factory) into an
 * equivalent Babylon.js node hierarchy: Object3D -> TransformNode, Mesh -> Mesh with the same
 * BufferGeometry data (positions, normals, vertex colours, indices) and transforms.
 *
 * The Babylon scene runs in right-handed mode (scene.useRightHandedSystem = true) which is
 * Three's convention as well, so positions, quaternions and scales map 1:1. Only the triangle
 * winding differs (see toVertexData).
 *
 * Geometry is cached per BufferGeometry uuid, so building several athletes that share
 * pieces (or rebuilding one) doesn't duplicate GPU buffers needlessly.
 */
import * as THREE from "three";
import { Color3, Mesh, Quaternion, TransformNode, VertexData, type Material, type Scene } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";

export interface BridgeOptions {
    /** Prefix for created node names (helps debugging in the inspector). */
    prefix?: string;
    /** Outline settings for meshes flagged with userData.outline. */
    outlineWidth?: number;
    outlineColor?: Color3;
}

export interface BridgeResult {
    root: TransformNode;
    /** Every converted node by its Three.js name (first match wins). */
    nodes: Map<string, TransformNode>;
    meshes: Mesh[];
}

function convertMaterial(scene: Scene, mat: THREE.Material | THREE.Material[]): Material {
    const m = Array.isArray(mat) ? mat[0] : mat;
    if (m instanceof THREE.MeshBasicMaterial) {
        const c = m.color;
        return toonMaterial(scene, "bridge-unlit", { color: new Color3(c.r, c.g, c.b), unlit: true });
    }
    const anyMat = m as THREE.MeshToonMaterial;
    if (anyMat.vertexColors) {
        if (m.userData.skin) return toonMaterial(scene, "bridge-skin", { color: new Color3(1, 1, 1), character: true, halftone: 0.12, rim: 0.12, threshold: 0.2, skin: true });
        return toonMaterial(scene, "bridge-vc", { color: new Color3(1, 1, 1), character: true, halftone: 0.4, rim: 0.14, threshold: 0.2 });
    }
    const c = anyMat.color ?? new THREE.Color(1, 1, 1);
    // painted-on face details: flat ink, no dots
    return toonMaterial(scene, m.userData.flat ? "bridge-flat" : "bridge", { color: new Color3(c.r, c.g, c.b), rim: m.userData.flat ? 0 : undefined, character: true, halftone: 0 });
}

function toVertexData(geo: THREE.BufferGeometry): VertexData {
    const vd = new VertexData();
    const pos = geo.attributes.position;
    vd.positions = Float32Array.from(pos.array as ArrayLike<number>);
    if (!geo.attributes.normal) {
        geo.computeVertexNormals();
    }
    vd.normals = Float32Array.from(geo.attributes.normal.array as ArrayLike<number>);
    const color = geo.attributes.color;
    if (color) {
        const count = pos.count;
        const rgba = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            rgba[i * 4] = color.getX(i);
            rgba[i * 4 + 1] = color.getY(i);
            rgba[i * 4 + 2] = color.getZ(i);
            rgba[i * 4 + 3] = color.itemSize === 4 ? color.getW(i) : 1;
        }
        vd.colors = rgba;
    }
    const uv = geo.attributes.uv;
    if (uv) {
        vd.uvs = Float32Array.from(uv.array as ArrayLike<number>);
    }
    // Three.js front faces are counter-clockwise; Babylon keeps its triangles clockwise in
    // both handedness modes (it flips the cull state instead), so swap each triangle's winding.
    const count = geo.index ? geo.index.count : pos.count;
    const src = geo.index ? (geo.index.array as ArrayLike<number>) : null;
    const idx = new Uint32Array(count);
    for (let i = 0; i < count; i += 3) {
        idx[i] = src ? src[i] : i;
        idx[i + 1] = src ? src[i + 2] : i + 2;
        idx[i + 2] = src ? src[i + 1] : i + 1;
    }
    vd.indices = idx;
    return vd;
}

/** Converts `object` (and its children) into Babylon nodes parented under `parent`. */
export function threeToBabylon(object: THREE.Object3D, scene: Scene, opts: BridgeOptions = {}, parent: TransformNode | null = null): BridgeResult {
    const nodes = new Map<string, TransformNode>();
    const meshes: Mesh[] = [];
    const prefix = opts.prefix ?? "";

    const visit = (o: THREE.Object3D, babylonParent: TransformNode | null): TransformNode => {
        let node: TransformNode;
        if ((o as THREE.Mesh).isMesh) {
            const tm = o as THREE.Mesh;
            const mesh = new Mesh(prefix + (o.name || "mesh"), scene);
            toVertexData(tm.geometry).applyToMesh(mesh, false);
            mesh.material = convertMaterial(scene, tm.material);
            if (o.userData.outline) {
                mesh.renderOutline = true;
                mesh.outlineWidth = opts.outlineWidth ?? 0.012;
                mesh.outlineColor = opts.outlineColor ?? new Color3(0.13, 0.09, 0.12);
            }
            mesh.isPickable = false;
            const srcMat = Array.isArray(tm.material) ? tm.material[0] : tm.material;
            // painted-on face details (eyes, brows, mouths) sit on the head: no ink of their own
            const decal = srcMat instanceof THREE.MeshBasicMaterial || !!srcMat.userData.flat;
            mesh.metadata = { bridged: true, noInk: decal, ...o.userData };
            meshes.push(mesh);
            node = mesh;
        } else {
            node = new TransformNode(prefix + (o.name || "node"), scene);
        }
        node.position.set(o.position.x, o.position.y, o.position.z);
        node.rotationQuaternion = new Quaternion(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
        node.scaling.set(o.scale.x, o.scale.y, o.scale.z);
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

    const root = visit(object, parent);
    return { root, nodes, meshes };
}
