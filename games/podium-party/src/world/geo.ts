import { Color3, Mesh, VertexData, type Material, type Scene } from "../engine/babylon";

/**
 * Tiny geometry builder for world meshes. Triangles are authored counter-clockwise (outward
 * normal = (b-a)x(c-a), like Three.js) and flipped to Babylon's winding on build.
 */
export class GeoBuilder {
    public positions: number[] = [];
    public colors: number[] = [];
    public uvs: number[] = [];
    public indices: number[] = [];

    public get vertexCount(): number {
        return this.positions.length / 3;
    }

    public vertex(x: number, y: number, z: number, c: Color3 | [number, number, number] = [1, 1, 1], u = 0, v = 0): number {
        this.positions.push(x, y, z);
        if (Array.isArray(c)) this.colors.push(c[0], c[1], c[2], 1);
        else this.colors.push(c.r, c.g, c.b, 1);
        this.uvs.push(u, v);
        return this.vertexCount - 1;
    }

    public tri(a: number, b: number, c: number): void {
        this.indices.push(a, b, c);
    }

    /** Quad a-b-c-d (counter-clockwise when seen from the front). */
    public quad(a: number, b: number, c: number, d: number): void {
        this.indices.push(a, b, c, a, c, d);
    }

    /**
     * Makes every triangle face the hint direction (useful for generated ribbons where the
     * sampling direction isn't known in advance).
     */
    public orient(hint: (x: number, y: number, z: number) => [number, number, number], from = 0): void {
        const p = this.positions;
        const idx = this.indices;
        for (let i = from; i < idx.length; i += 3) {
            const a = idx[i] * 3,
                b = idx[i + 1] * 3,
                c = idx[i + 2] * 3;
            const ux = p[b] - p[a],
                uy = p[b + 1] - p[a + 1],
                uz = p[b + 2] - p[a + 2];
            const vx = p[c] - p[a],
                vy = p[c + 1] - p[a + 1],
                vz = p[c + 2] - p[a + 2];
            const nx = uy * vz - uz * vy,
                ny = uz * vx - ux * vz,
                nz = ux * vy - uy * vx;
            const [hx, hy, hz] = hint((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3);
            if (nx * hx + ny * hy + nz * hz < 0) {
                const t = idx[i + 1];
                idx[i + 1] = idx[i + 2];
                idx[i + 2] = t;
            }
        }
    }

    /** Appends a box (axis aligned, centred at x,y,z). */
    public box(x: number, y: number, z: number, w: number, h: number, d: number, c: Color3 | [number, number, number]): void {
        const hw = w / 2,
            hh = h / 2,
            hd = d / 2;
        const faces: [number, number, number][][] = [
            [
                [-hw, -hh, hd],
                [hw, -hh, hd],
                [hw, hh, hd],
                [-hw, hh, hd],
            ],
            [
                [hw, -hh, -hd],
                [-hw, -hh, -hd],
                [-hw, hh, -hd],
                [hw, hh, -hd],
            ],
            [
                [hw, -hh, hd],
                [hw, -hh, -hd],
                [hw, hh, -hd],
                [hw, hh, hd],
            ],
            [
                [-hw, -hh, -hd],
                [-hw, -hh, hd],
                [-hw, hh, hd],
                [-hw, hh, -hd],
            ],
            [
                [-hw, hh, hd],
                [hw, hh, hd],
                [hw, hh, -hd],
                [-hw, hh, -hd],
            ],
            [
                [-hw, -hh, -hd],
                [hw, -hh, -hd],
                [hw, -hh, hd],
                [-hw, -hh, hd],
            ],
        ];
        for (const f of faces) {
            const v = f.map(([a, b, cc]) => this.vertex(x + a, y + b, z + cc, c));
            this.quad(v[0], v[1], v[2], v[3]);
        }
    }

    public build(name: string, scene: Scene, material: Material | null, opts: { flat?: boolean } = {}): Mesh {
        const mesh = new Mesh(name, scene);
        const vd = new VertexData();
        const flipped = this.indices.slice();
        for (let i = 0; i < flipped.length; i += 3) {
            const t = flipped[i + 1];
            flipped[i + 1] = flipped[i + 2];
            flipped[i + 2] = t;
        }
        let positions = this.positions;
        let colors = this.colors;
        let uvs = this.uvs;
        let indices = flipped;
        if (opts.flat) {
            // unshare vertices for faceted shading
            const p: number[] = [];
            const c: number[] = [];
            const u: number[] = [];
            const ind: number[] = [];
            for (let i = 0; i < flipped.length; i++) {
                const k = flipped[i];
                p.push(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]);
                c.push(colors[k * 4], colors[k * 4 + 1], colors[k * 4 + 2], colors[k * 4 + 3]);
                u.push(uvs[k * 2], uvs[k * 2 + 1]);
                ind.push(i);
            }
            positions = p;
            colors = c;
            uvs = u;
            indices = ind;
        }
        vd.positions = positions;
        vd.indices = indices;
        vd.colors = colors;
        vd.uvs = uvs;
        const normals: number[] = [];
        VertexData.ComputeNormals(positions, indices, normals);
        vd.normals = normals;
        vd.applyToMesh(mesh);
        mesh.material = material;
        mesh.isPickable = false;
        return mesh;
    }
}

export function hex(c: string): Color3 {
    return Color3.FromHexString(c);
}

export function mixColor(a: Color3, b: Color3, t: number): Color3 {
    return new Color3(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}
