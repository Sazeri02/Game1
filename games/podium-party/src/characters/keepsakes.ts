import { Vector3 } from "../engine/babylon";
import type { Accessory } from "./appearance";
import { catmullRom, fromTo, Geo, mergeGeometries, sphere, torus } from "./kit";

// The things that come in parcels, and the ones that come from falling over: small sculpts for the
// head, the neck and the wrist. Everything is in the head joint's space except the shells and the watch.

export interface Fitting {
    accessory: Accessory;
    /** the centre and radius of the skull */
    centre: Vector3;
    R: number;
    /** how far out the hair stands, as a share of R */
    hair: number;
    /** the skin's distance from the centre in a direction */
    surface: (d: [number, number, number]) => number;
    finish: (g: Geo, colour: string) => Geo;
}

const dir = (elevation: number, phi: number) => new Vector3(Math.cos(elevation) * Math.sin(phi), Math.sin(elevation), Math.cos(elevation) * Math.cos(phi));

/** A curved sheet over the head: `at(u, v)` gives elevation, angle and distance from the centre. */
function sheet(f: Fitting, n: number, m: number, at: (u: number, v: number) => [number, number, number], inward = false): Geo {
    const p: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
        const [e, a, r] = at(i / n, j / m);
        const d = dir(e, a);
        p.push(f.centre.x + d.x * r, f.centre.y + d.y * r, f.centre.z + d.z * r);
        if (i === n || j === m) continue;
        const k = i * (m + 1) + j;
        const q = k + m + 1;
        if (inward) idx.push(k, k + 1, q, q, k + 1, q + 1);
        else idx.push(k, q, k + 1, q, q + 1, k + 1);
    }
    return Geo.from(p, idx).computeVertexNormals();
}

/** A tube along points on the head. */
function tube(f: Fitting, points: [number, number, number][], radius: number, colour: string, sides = 8): Geo {
    const curve = catmullRom(points.map(([e, a, r]) => dir(e, a).scaleInPlace(r).addInPlace(f.centre)));
    return f.finish(pipe((t) => curve.point(t), radius, points.length * 6, sides), colour);
}

function pipe(curve: (t: number) => Vector3, radius: number, steps: number, sides: number, closed = false): Geo {
    const p: number[] = [];
    const idx: number[] = [];
    const up = new Vector3(0.3, 1, 0.2).normalize();
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const c = curve(t);
        const d = curve(Math.min(1, t + 0.01)).subtract(curve(Math.max(0, t - 0.01))).normalize();
        const x = Vector3.Cross(up, d).normalize();
        const y = Vector3.Cross(d, x);
        const r = closed || (i > 0 && i < steps) ? radius : radius * 0.3;
        for (let j = 0; j <= sides; j++) {
            const a = (j / sides) * Math.PI * 2;
            p.push(c.x + (x.x * Math.cos(a) + y.x * Math.sin(a)) * r, c.y + (x.y * Math.cos(a) + y.y * Math.sin(a)) * r, c.z + (x.z * Math.cos(a) + y.z * Math.sin(a)) * r);
            if (i === steps || j === sides) continue;
            const k = i * (sides + 1) + j;
            idx.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1);
        }
    }
    return Geo.from(p, idx).computeVertexNormals();
}

/** What an accessory adds to the head, if anything. */
export function headKeepsake(f: Fitting): Geo[] {
    const { R, hair } = f;
    const out: Geo[] = [];
    switch (f.accessory) {
        case "plaster": {
            // two strips across the cheekbone, put on in a hurry
            const at = dir(-0.3, -0.5);
            const right = new Vector3(Math.cos(-0.5), 0, -Math.sin(-0.5));
            const up = Vector3.Cross(at, right).normalize();
            for (const [turn, lift] of [[0.62, 0.008], [-0.72, 0.012]]) {
                const strip = (hw: number, hh: number, raise: number, colour: string) => {
                    const p: number[] = [];
                    const idx: number[] = [];
                    const n = 10, m = 4;
                    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
                        const u = (i / n) * 2 - 1;
                        const v = (j / m) * 2 - 1;
                        const x = u * hw;
                        const y = v * hh * (Math.abs(u) > 0.72 ? Math.sqrt(1 - ((Math.abs(u) - 0.72) / 0.28) ** 2 * 0.86) : 1);
                        const d = at.add(right.scale(x * Math.cos(turn) - y * Math.sin(turn))).add(up.scale(x * Math.sin(turn) + y * Math.cos(turn))).normalize();
                        const r = f.surface([d.x, d.y, d.z]) + raise * (Math.abs(u) === 1 || Math.abs(v) === 1 ? 0.2 : 1);
                        p.push(f.centre.x + d.x * r, f.centre.y + d.y * r, f.centre.z + d.z * r);
                        if (i === n || j === m) continue;
                        const k = i * (m + 1) + j;
                        idx.push(k, k + m + 1, k + 1, k + m + 1, k + m + 2, k + 1);
                    }
                    out.push(f.finish(Geo.from(p, idx).computeVertexNormals(), colour));
                };
                strip(0.25, 0.07, lift, "#fff3de");
                strip(0.075, 0.055, lift + 0.004, "#f0a878");
            }
            break;
        }
        case "sleepMask": {
            // pushed up out of the way, and ready for the coach home
            const r = R * hair + 0.012;
            const lid = (phi: number) => 0.2 + 0.055 * Math.cos((Math.abs(phi) - 0.4) * 3.2) - 0.05 * Math.exp(-((phi / 0.16) ** 2));
            const mid = 0.5;
            const face = (grow: number, raise: number, colour: string) => out.push(f.finish(sheet(f, 26, 8, (u, v) => {
                const phi = (u * 2 - 1) * (0.86 + grow);
                const e = (v * 2 - 1) * (lid(phi) + grow) * Math.sqrt(Math.max(0, 1 - (Math.abs(u * 2 - 1) ** 6)));
                const edge = Math.abs(u * 2 - 1) > 0.99 || v === 0 || v === 1;
                return [mid + e, phi, r + (edge ? -0.02 : raise)];
            }), colour));
            face(0.04, 0.004, "#ffcf6b");
            face(0, 0.012, "#6b4fa0");
            for (const s of [-1, 1]) {
                const lash = (t: number) => [mid - 0.03 - 0.075 * Math.cos((t - 0.5) * 2.7), s * (0.4 + (t - 0.5) * 0.42), r + 0.016] as [number, number, number];
                out.push(tube(f, [0, 0.25, 0.5, 0.75, 1].map(lash), 0.0055, "#fff1d6", 6));
                for (const t of [0.12, 0.5, 0.88]) {
                    const [e, a, q] = lash(t);
                    out.push(tube(f, [[e, a, q], [e - 0.06, a + (t - 0.5) * 0.09, q]], 0.005, "#fff1d6", 6));
                }
            }
            out.push(f.finish(sheet(f, 40, 1, (u, v) => {
                const phi = 0.8 + u * (Math.PI * 2 - 1.6);
                return [mid - 0.28 * (0.5 - 0.5 * Math.cos((phi - 0.8) / (Math.PI * 2 - 1.6) * Math.PI * 2)) + (v - 0.5) * 0.1, phi, R * hair + 0.008];
            }), "#3d2d66"));
            break;
        }
        case "pencil": {
            // behind the ear, where it has been since the interval
            const a = new Vector3(-R * 1.3, R * 0.1, -R * 0.5).addInPlace(f.centre);
            const b = new Vector3(-R * 1.08, R * 0.5, R * 1.12).addInPlace(f.centre);
            const d = b.subtract(a);
            const L = d.length();
            const q = fromTo(new Vector3(0, 1, 0), d.scale(1 / L));
            const prism = (y0: number, y1: number, r0: number, r1: number, colour: string, sides = 6) => {
                const p: number[] = [];
                const idx: number[] = [];
                for (let i = 0; i < sides; i++) {
                    const s0 = (i / sides) * Math.PI * 2, s1 = ((i + 1) / sides) * Math.PI * 2;
                    const k = p.length / 3;
                    p.push(Math.cos(s0) * r0, y0, Math.sin(s0) * r0, Math.cos(s1) * r0, y0, Math.sin(s1) * r0, Math.cos(s0) * r1, y1, Math.sin(s0) * r1, Math.cos(s1) * r1, y1, Math.sin(s1) * r1);
                    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
                }
                out.push(f.finish(Geo.from(p, idx).computeVertexNormals().place(a, q), colour));
            };
            prism(0, L * 0.1, 0.014, 0.015, "#e98aa0", 10);
            prism(L * 0.1, L * 0.16, 0.0155, 0.0155, "#d8d4e4", 10);
            prism(L * 0.16, L * 0.84, 0.0145, 0.0145, "#ffc42e");
            prism(L * 0.84, L * 0.97, 0.0145, 0.004, "#f4d6a4");
            prism(L * 0.96, L * 1.01, 0.0052, 0.0004, "#22203a");
            break;
        }
        case "paperCrown": {
            // out of a cracker: a strip of tissue with points cut in it, never quite the right size
            const N = 9;
            const r = R * hair;
            const low = r * Math.sin(0.4);
            const rim = Math.sqrt(r * r - low * low) + 0.012;
            const side = (inside: boolean) => {
                const p: number[] = [];
                const idx: number[] = [];
                const steps = N * 6;
                for (let i = 0; i <= steps; i++) {
                    const a = (i / steps) * Math.PI * 2;
                    const t = Math.abs(((i / 6) % 1) * 2 - 1);
                    const top = 0.075 + 0.1 * t + 0.008 * Math.sin(a * 3);
                    const dip = -0.03 * Math.cos(a) + 0.012;
                    for (const [y, q] of [[0, 0], [0.05, 0.002], [top, 0.014 + 0.012 * t]]) {
                        const rr = rim + q - (inside ? 0.005 : 0);
                        p.push(f.centre.x + Math.sin(a) * rr, f.centre.y + low + y + dip, f.centre.z + Math.cos(a) * rr);
                    }
                    if (i === steps) continue;
                    for (let j = 0; j < 2; j++) {
                        const k = i * 3 + j;
                        if (inside) idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
                        else idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
                    }
                }
                out.push(f.finish(Geo.from(p, idx).computeVertexNormals(), inside ? "#c98a1c" : "#ffc62f"));
            };
            side(false);
            side(true);
            break;
        }
        case "helmet": {
            // stuffed leather rolls and a strap, from before anybody had thought about it
            const r = R * 1.15;
            const leather = "#e0a75c";
            for (let i = -3; i <= 3; i++) {
                const x = i / 3.4;
                const curve: [number, number, number][] = [];
                for (let k = 0; k <= 8; k++) {
                    // over the crown from the brow to the nape, in the plane x = const
                    const t = -0.98 + (k / 8) * 2.7;
                    const v = new Vector3(x * 0.86, Math.cos(t) * Math.sqrt(1 - (x * 0.86) ** 2), -Math.sin(t) * Math.sqrt(1 - (x * 0.86) ** 2));
                    curve.push([Math.asin(v.y), Math.atan2(v.x, v.z), r]);
                }
                out.push(tube(f, curve, 0.03, i % 2 ? "#c9823e" : leather, 10));
            }
            const ring: [number, number, number][] = [];
            for (let k = 0; k <= 16; k++) {
                const a = (k / 16) * Math.PI * 2;
                ring.push([0.36 - 0.36 * (0.5 - 0.5 * Math.cos(a)), a, r + 0.004]);
            }
            out.push(tube(f, ring, 0.026, "#8c3f22", 10));
            for (const s of [-1, 1]) out.push(tube(f, [[0.1, s * 1.62, r], [-0.45, s * 1.42, R * 1.05], [-1.05, s * 0.9, R * 1.02], [-1.35, 0, R * 1.0]], 0.009, "#3a2018", 7));
            break;
        }
        case "headset": {
            // the booth's own: two big cans, a sprung band, and a microphone that catches everything
            const r = R * Math.max(1.05, hair) + 0.018;
            const band: [number, number, number][] = [];
            for (let k = 0; k <= 10; k++) {
                const a = -1.45 + (k / 10) * 2.9;
                band.push([Math.asin(Math.cos(a) * 0.998), a < 0 ? -Math.PI / 2 : Math.PI / 2, r]);
            }
            out.push(tube(f, band, 0.02, "#22203a", 10));
            for (const s of [-1, 1]) {
                const at = f.centre.add(new Vector3(s * R * 1.05, -R * 0.02, -R * 0.02));
                const q = fromTo(new Vector3(0, 0, 1), new Vector3(s, 0, 0));
                out.push(f.finish(sphere(1, 22, 14).scale(0.098, 0.115, 0.05).place(at, q), "#22203a"));
                out.push(f.finish(sphere(1, 20, 12).scale(0.066, 0.08, 0.03).place(at.add(new Vector3(s * 0.034, 0, 0)), q), "#e8432f"));
                out.push(f.finish(sphere(1, 14, 8).scale(0.022, 0.026, 0.02).place(at.add(new Vector3(s * 0.056, 0, 0)), q), "#ffc83d"));
            }
            const lip = R * 1.13;
            out.push(tube(f, [[-0.1, 1.5, R * 1.12], [-0.42, 1.12, R * 1.14], [-0.6, 0.66, lip], [-0.62, 0.36, lip]], 0.0095, "#22203a", 8));
            out.push(f.finish(sphere(1, 16, 12).scale(0.034, 0.028, 0.028).place(dir(-0.62, 0.3).scaleInPlace(lip).addInPlace(f.centre)), "#ffc83d"));
            break;
        }
        case "bobble": {
            const r = R * 1.17;
            const wool = "#2f5fc4";
            const cream = "#fff1d6";
            // ribbed dome, two bands of pattern, a turned-up brim and a bobble that nearly weighs more
            const bands: [number, number, string][] = [[0.3, 0.62, wool], [0.62, 0.72, cream], [0.72, 0.84, "#e8432f"], [0.84, 0.94, cream], [0.94, 1.5, wool]];
            for (const [e0, e1, colour] of bands) out.push(f.finish(sheet(f, 72, 6, (u, v) => {
                const a = -u * Math.PI * 2;
                const e = e0 + (e1 - e0) * v;
                return [e, a, r * (1 + 0.012 * Math.cos(a * 24)) + 0.02 * Math.sin(Math.min(1, e / 1.4) * Math.PI)];
            }, true), colour));
            out.push(f.finish(sheet(f, 72, 6, (u, v) => {
                const a = -u * Math.PI * 2;
                return [0.17 + 0.25 * v - 0.11 * (0.5 - 0.5 * Math.cos(a)), a, r * (1.035 + 0.014 * Math.cos(a * 24)) + 0.016 * Math.sin(v * Math.PI)];
            }, true), "#e8432f"));
            const top = f.centre.add(new Vector3(0, r + 0.085, -0.01));
            out.push(f.finish(sphere(0.072, 18, 12).place(top), cream));
            for (let i = 0; i < 46; i++) {
                const y = 1 - (2 * (i + 0.5)) / 46;
                const a = i * 2.39996;
                const q = Math.sqrt(1 - y * y);
                const d = new Vector3(q * Math.cos(a), y, q * Math.sin(a));
                out.push(f.finish(sphere(0.02, 7, 5).place(top.add(d.scale(0.068))), i % 3 ? cream : "#f0d9b0"));
            }
            break;
        }
    }
    return out;
}

/** A string of shells round the neck, in the chest joint's space. */
export function shellNecklace(finish: Fitting["finish"], h: number, w: number): Geo {
    const out: Geo[] = [];
    const y = 0.172 * h;
    const at = (a: number) => new Vector3(Math.sin(a) * 0.108 * w, y - 0.074 * h * (0.5 + 0.5 * Math.cos(a)) ** 1.5 + 0.012, Math.cos(a) * 0.104 + 0.02);
    out.push(finish(pipe((t) => at(t * Math.PI * 2), 0.0055, 40, 6, true), "#5b3b2a"));
    const N = 13;
    for (let i = 0; i < N; i++) {
        const a = ((i / (N - 1)) * 2 - 1) * 1.75;
        const big = 1 - Math.abs(i / (N - 1) * 2 - 1) * 0.45;
        const out3 = new Vector3(Math.sin(a), 0.12, Math.cos(a)).normalize();
        const c = at(a).add(out3.scale(0.012));
        const q = fromTo(new Vector3(0, 0, 1), out3);
        out.push(finish(sphere(1, 12, 8).scale(0.021 * big, 0.03 * big, 0.013).place(c, q), i % 2 ? "#ffd9c2" : "#fff6e4"));
        out.push(finish(sphere(1, 8, 6).scale(0.004, 0.021 * big, 0.005).place(c.add(out3.scale(0.0095)), q), "#d4826a"));
    }
    return mergeGeometries(out);
}

/** A very large watch, in the hand joint's space (the left). */
export function wristWatch(finish: Fitting["finish"], w: number): Geo {
    const y = 0.036;
    const out: Geo[] = [];
    const r = 0.044 * w;
    const strap = torus(r, 0.0125, 8, 26).scale(1, 1, 1.55).place([0, y, 0], [Math.PI / 2, 0, 0]);
    out.push(finish(strap, "#3b2a24"));
    const side = new Vector3(0.8, 0, 0.75).normalize();
    const q = fromTo(new Vector3(0, 0, 1), side);
    const c = side.scale(r + 0.013).add(new Vector3(0, y, 0));
    out.push(finish(sphere(1, 22, 10).scale(0.041, 0.041, 0.016).place(c, q), "#ffc43a"));
    out.push(finish(sphere(1, 20, 8).scale(0.032, 0.032, 0.0062).place(c.add(side.scale(0.0125)), q), "#fff7e6"));
    const hand = (angle: number, length: number) => sphere(1, 8, 6).scale(0.0032, length, 0.0022).translate(0, length * 0.8, 0.0194).rotateZ(angle).place(c, q);
    out.push(finish(hand(0, 0.0125), "#1c1a36"), finish(hand(-1.9, 0.0095), "#1c1a36"), finish(hand(2.4, 0.013), "#e8432f"));
    return mergeGeometries(out);
}

