/**
 * Venue layout (metres). Y is up, the scene is right-handed. The home straight runs along +X
 * on the +Z side of the stadium (main stand side). Runners go from -X to +X.
 */
export const TRACK = {
    straight: 84.39,
    radius: 36.5,
    laneWidth: 1.22,
    lanes: 8,
    /** x of the finish line (end of the home straight). */
    finishX: 84.39 / 2,
    /** chute extension for the 100/110 m starts */
    chuteStartX: -76,
};

export const TRACK_WIDTH = TRACK.laneWidth * TRACK.lanes;
export const PERIMETER = 2 * TRACK.straight + 2 * Math.PI * TRACK.radius;

/** Centre z of a lane (1-based) on the home straight. */
export function laneZ(lane: number): number {
    return TRACK.radius + TRACK.laneWidth * (lane - 0.5);
}

/** Inner curb point at arc length u around the oval + outward normal. */
export function ovalAt(u: number): { x: number; z: number; nx: number; nz: number } {
    const { straight: LS, radius: R } = TRACK;
    u = ((u % PERIMETER) + PERIMETER) % PERIMETER;
    if (u < LS) return { x: -LS / 2 + u, z: R, nx: 0, nz: 1 };
    u -= LS;
    const arc = Math.PI * R;
    if (u < arc) {
        const a = Math.PI / 2 - u / R;
        return { x: LS / 2 + R * Math.cos(a), z: R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
    }
    u -= arc;
    if (u < LS) return { x: LS / 2 - u, z: -R, nx: 0, nz: -1 };
    u -= LS;
    const a = -Math.PI / 2 - u / R;
    return { x: -LS / 2 + R * Math.cos(a), z: R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
}

/** A spot on a lap, the way it runs from there (t) and the way out of the oval (n). */
export interface LapPoint {
    x: number;
    z: number;
    tx: number;
    tz: number;
    nx: number;
    nz: number;
}

/**
 * `s` metres into a 400 m lap in a lane (1-based) that ends at the finish line. The wider lanes start
 * further round the first bend, which is all a stagger is. Past 400 it carries on into the next lap.
 */
export function lapAt(lane: number, s: number): LapPoint {
    const { straight: LS } = TRACK;
    const r = laneZ(lane);
    const arc = Math.PI * r;
    const lap = 2 * (LS + arc);
    let d = (((lap - 400 + s) % lap) + lap) % lap;
    const bend = (cx: number, a: number): LapPoint => ({ x: cx + r * Math.cos(a), z: r * Math.sin(a), tx: Math.sin(a), tz: -Math.cos(a), nx: Math.cos(a), nz: Math.sin(a) });
    if (d < arc) return bend(LS / 2, Math.PI / 2 - d / r);
    d -= arc;
    if (d < LS) return { x: LS / 2 - d, z: -r, tx: -1, tz: 0, nx: 0, nz: -1 };
    d -= LS;
    if (d < arc) return bend(-LS / 2, -Math.PI / 2 - d / r);
    return { x: -LS / 2 + d - arc, z: r, tx: 1, tz: 0, nx: 0, nz: 1 };
}

/** Sample positions around the oval (dense on curves, sparse on straights). */
export function ovalSamples(curveSegments = 48, straightSegments = 8): number[] {
    const { straight: LS, radius: R } = TRACK;
    const arc = Math.PI * R;
    const out: number[] = [];
    const push = (from: number, len: number, n: number) => {
        for (let i = 0; i < n; i++) out.push(from + (len * i) / n);
    };
    push(0, LS, straightSegments);
    push(LS, arc, curveSegments);
    push(LS + arc, LS, straightSegments);
    push(2 * LS + arc, arc, curveSegments);
    return out;
}

export const EVENTS_LAYOUT = {
    sprint: { startX: TRACK.finishX - 100, finishX: TRACK.finishX },
    hurdles: {
        startX: TRACK.finishX - 110,
        finishX: TRACK.finishX,
        first: 13.72,
        spacing: 9.14,
        count: 10,
        height: 1.067,
    },
    longJump: {
        /** runway along x on the infield, near the home straight */
        z: TRACK.radius - 8,
        boardX: 8,
        /** a shortened run-up (30 m painted): the whole approach fits a broadcast shot */
        runwayStartX: -22,
        pitStartX: 9,
        pitLength: 10,
        pitWidth: 3,
    },
    javelin: { z: 4, lineX: -48, runwayStartX: -76, arcRadius: 8 },
    hammer: { x: -62, z: -14, cageRadius: 4.2, circleRadius: 1.0675 },
    /** along the back straight, running +x into the box */
    poleVault: { z: -TRACK.radius + 6.5, runwayStartX: -26, boxX: 14 },
    /** at the finish end, inside the bend: a fan to curve in on, and a tongue behind it for the first strides */
    highJump: { barX: TRACK.straight / 2 + 22.9, z: 9, fan: 14, tongue: { from: -18.4, to: -11.5, z0: 3.2, z1: 5.6 } },
    /** four beds in a row, long side to the grandstand (they are only there while somebody is on them) */
    trampoline: { x: -2, z: 11 },
    /** the platform, long side to the grandstand, with the far stand to lift in front of (there when it is needed) */
    weightlifting: { x: -12, z: -4 },
    /** four stands and the two huts, facing the open end, where there is sky to shoot at (there when they are needed) */
    clays: { x: -6, z: -3, turn: -Math.PI / 2 - 0.17 },
    archery: { x: -40, z: -24, targetX: 30 },
    podium: { x: 32, z: TRACK.radius - 14 },
    /** the Half-time Show has the middle of the grass to itself */
    halfTime: {
        dash: { startX: -26, finishX: 20, z: 9, lane: 2.3 },
        sack: { startX: -17, finishX: 17, z: 11, lane: 1.75 },
        tug: { x: 0, z: 12 },
    },
};
