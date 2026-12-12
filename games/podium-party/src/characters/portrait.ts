import { Color3 } from "../engine/babylon";
import { irisTones, type FaceLook } from "../engine/face";
import type { Appearance } from "./appearance";
import type { HeadShape } from "./sculpt/head";

/** Model sheets for the Field. Distances are measured along the face in mm. */
interface Portrait {
    shape: HeadShape;
    eye: [spacing: number, width: number, height: number, tilt: number];
    iris: string;
    brow: [weight: number, angle: number];
    smile: [width: number, lift: number, skew: number];
    feature?: "freckles" | "mole" | "moustache" | "stubble";
    browColor?: string;
}

const FIELD: Record<string, Portrait> = {
    vance: { shape: "square", eye: [84, 52, 44, 0.14], iris: "#192435", brow: [1.3, 0.16], smile: [1.13, 0.64, 0.93] },
    okafor: { shape: "heart", eye: [86, 54, 49, 0.18], iris: "#331810", brow: [1.06, 0.08], smile: [1.1, 0.78, 0.2] },
    lund: { shape: "lean", eye: [82, 48, 43, -0.08], iris: "#184148", brow: [0.88, -0.04], smile: [0.9, 0.45, -0.2], feature: "freckles" },
    wrona: { shape: "square", eye: [88, 45, 37, -0.08], iris: "#20362d", brow: [1.6, 0.16], smile: [1.1, 0.33, 0.06], feature: "moustache", browColor: "#573221" },
    ferran: { shape: "heart", eye: [84, 50, 52, 0.1], iris: "#342416", brow: [0.92, -0.06], smile: [1.17, 1, -0.86], feature: "mole" },
    arata: { shape: "round", eye: [81, 52, 51, 0.03], iris: "#331b16", brow: [1.16, 0.05], smile: [1, 0.94, 0.35] },
    duval: { shape: "lean", eye: [82, 51, 41, 0.15], iris: "#193553", brow: [0.83, -0.03], smile: [0.96, 0.62, 0.73], feature: "mole" },
    whitlock: { shape: "oval", eye: [90, 49, 43, -0.11], iris: "#214548", brow: [1.13, -0.16], smile: [1.1, 0.86, -0.38], feature: "stubble" },
    desta: { shape: "oval", eye: [83, 54, 46, 0.09], iris: "#321909", brow: [1.03, 0.04], smile: [0.98, 0.64, -0.06], feature: "freckles" },
    quintero: { shape: "round", eye: [87, 50, 51, -0.03], iris: "#264033", brow: [1.23, -0.08], smile: [1.12, 0.83, 0.55] },
    halvorsen: { shape: "square", eye: [86, 52, 42, 0.16], iris: "#162f52", brow: [1.17, 0.13], smile: [0.89, 0.02, 0.05] },
    clarke: { shape: "oval", eye: [86, 54, 50, 0.02], iris: "#412313", brow: [1.07, -0.12], smile: [1.27, 1.12, -0.27] },
};

export function portraitFor(app: Appearance): Portrait {
    const rival = app.portrait && FIELD[app.portrait];
    if (rival) return rival;
    // Keep the player's features consistent through changes to hair, clothing and complexion.
    const b = app.build;
    const h = Math.max(-1, Math.min(1, (app.height - 1) * 15));
    return {
        shape: b >= 0.74 ? "square" : h < -0.6 ? "round" : b < 0.26 ? "lean" : app.lashes ? "heart" : "oval",
        eye: [82 + b * 6, 56 + b * 2, 49 - h * 3, app.lashes ? 0.16 : 0.08],
        iris: app.eyes,
        brow: [app.lashes ? 0.95 : 1.13 + b * 0.16, 0.06],
        smile: [1 + b * 0.08, 0.95, 0.57],
        feature: b > 0.44 && b < 0.7 ? "freckles" : undefined,
    };
}

/** The same measurements position the painted eyes, glasses and goggles. */
export function faceLook(app: Appearance): FaceLook {
    const portrait = portraitFor(app);
    const [spacing, width, height, tilt] = portrait.eye;
    const [weight, angle] = portrait.brow;
    const [scale, lift, skew] = portrait.smile;
    const ink = Color3.FromHexString("#221322");
    const hair = app.hairStyle === "bald" ? Color3.FromHexString(app.skin).scale(0.48) : Color3.FromHexString(app.hair);
    return {
        ...irisTones(portrait.iris),
        lash: ink,
        brow: portrait.browColor ? Color3.FromHexString(portrait.browColor) : Color3.Lerp(hair, ink, 0.38),
        lashes: app.lashes,
        eyeX: spacing * 0.001,
        eyeY: 0.002,
        eyeA: width * 0.00104,
        eyeB: height * 0.00094,
        tilt,
        irisSize: Math.min(0.76, 0.69 * height / width + 0.04),
        browY: height * 0.001 + 0.02,
        browWeight: weight * 1.05,
        browAngle: angle,
        mouthY: portrait.shape === "round" ? -0.105 : portrait.feature === "moustache" ? -0.127 : -0.113,
        mouthWidth: scale * 1.21,
        smile: lift,
        skew,
        feature: portrait.feature,
    };
}
