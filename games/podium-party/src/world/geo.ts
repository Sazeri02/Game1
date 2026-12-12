import { Color3, Mesh, VertexData, type Material, type Scene } from "../engine/babylon";

export type Point3 = [number, number, number];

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

    /** Appends a low-poly ellipsoid (lat/long), coloured by `c` or by a function of height 0..1. */
    public ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number, c: Color3 | ((t: number) => Color3), seg = 8, rings = 6): void {
        const start = this.vertexCount;
        for (let i = 0; i <= rings; i++) {
            const th = (i / rings) * Math.PI;
            for (let j = 0; j <= seg; j++) {
                const ph = (j / seg) * Math.PI * 2;
                const py = Math.cos(th);
                const col = typeof c === "function" ? c((py + 1) / 2) : c;
                this.vertex(x + rx * Math.sin(th) * Math.cos(ph), y + ry * py, z + rz * Math.sin(th) * Math.sin(ph), col);
            }
        }
        const from = this.indices.length;
        for (let i = 0; i < rings; i++) {
            for (let j = 0; j < seg; j++) {
                const a = start + i * (seg + 1) + j;
                this.quad(a, a + 1, a + seg + 2, a + seg + 1);
            }
        }
        this.orient((px, py, pz) => [(px - x) / rx, (py - y) / ry, (pz - z) / rz], from);
    }

    /** An open tube between two joints. The narrow end may be tapered. */
    public tube(a: Point3, b: Point3, radius: number, c: Color3, endRadius = radius, sides = 5): void {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dz = b[2] - a[2];
        const length = Math.hypot(dx, dy, dz);
        if (length < 1e-6) return;
        const horizontal = Math.hypot(dx, dz);
        // An orthogonal frame with the first axis parallel to the ground.
        const ux = horizontal ? dz / horizontal : 1;
        const uz = horizontal ? -dx / horizontal : 0;
        const vx = dy * uz / length;
        const vy = (dz * ux - dx * uz) / length;
        const vz = -dy * ux / length;
        const start = this.vertexCount;
        for (let k = 0; k < sides; k++) {
            const angle = 2 * Math.PI * k / sides;
            const cos = Math.cos(angle), sin = Math.sin(angle);
            const x = ux * cos + vx * sin;
            const y = vy * sin;
            const z = uz * cos + vz * sin;
            this.vertex(a[0] + x * radius, a[1] + y * radius, a[2] + z * radius, c);
            this.vertex(b[0] + x * endRadius, b[1] + y * endRadius, b[2] + z * endRadius, c);
            const i = start + k * 2;
            const j = start + ((k + 1) % sides) * 2;
            this.quad(i, j, j + 1, i + 1);
        }
    }

    /** Appends a capped cylinder/cone along +Y from y0 to y1. */
    public cylinder(x: number, y0: number, z: number, rBottom: number, rTop: number, y1: number, c: Color3, seg = 8): void {
        const from = this.indices.length;
        const b: number[] = [];
        const t: number[] = [];
        for (let j = 0; j < seg; j++) {
            const ph = (j / seg) * Math.PI * 2;
            b.push(this.vertex(x + Math.cos(ph) * rBottom, y0, z + Math.sin(ph) * rBottom, c));
            t.push(this.vertex(x + Math.cos(ph) * rTop, y1, z + Math.sin(ph) * rTop, c));
        }
        for (let j = 0; j < seg; j++) {
            const n = (j + 1) % seg;
            this.quad(b[j], b[n], t[n], t[j]);
        }
        this.orient((px, _py, pz) => [px - x, 0, pz - z], from);
        if (rTop > 0.001) {
            const top = this.vertex(x, y1, z, c);
            const f2 = this.indices.length;
            for (let j = 0; j < seg; j++) this.tri(top, t[j], t[(j + 1) % seg]);
            this.orient(() => [0, 1, 0], f2);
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
