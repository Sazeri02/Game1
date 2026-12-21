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
    archery: { x: -40, z: -24, targetX: 30 },
    podium: { x: 32, z: TRACK.radius - 14 },
};
