/**
 * Shared skeleton layout used by the Three.js character factory (authoring side) and the
 * Babylon animation system (runtime side). The index order is the layout of pose buffers.
 *
 * Conventions (rest pose = standing straight, arms hanging down, facing +Z, character's
 * left = +X, right-handed, Y up):
 *  - rotation X > 0 : limb/torso pitches forward-down for torso & head, BACKWARD for legs/arms
 *  - rotation Y > 0 : yaw toward the character's left
 *  - rotation Z > 0 : rolls +Y toward +X (left arm abducts outward with +Z, right arm with -Z)
 */
export const JOINT_NAMES = [
    "hips",
    "spine",
    "chest",
    "neck",
    "head",
    "shoulderL",
    "elbowL",
    "handL",
    "shoulderR",
    "elbowR",
    "handR",
    "thighL",
    "kneeL",
    "footL",
    "thighR",
    "kneeR",
    "footR",
] as const;

export type JointName = (typeof JOINT_NAMES)[number];
export const JOINT_COUNT = JOINT_NAMES.length;

export const J = Object.fromEntries(JOINT_NAMES.map((n, i) => [n, i])) as { [K in JointName]: number };

/** Parent of each joint in the hierarchy (-1 = root). */
export const JOINT_PARENT: Record<JointName, JointName | null> = {
    hips: null,
    spine: "hips",
    chest: "spine",
    neck: "chest",
    head: "neck",
    shoulderL: "chest",
    elbowL: "shoulderL",
    handL: "elbowL",
    shoulderR: "chest",
    elbowR: "shoulderR",
    handR: "elbowR",
    thighL: "hips",
    kneeL: "thighL",
    footL: "kneeL",
    thighR: "hips",
    kneeR: "thighR",
    footR: "kneeR",
};

/** Body measurements (metres) for a neutral athlete; the factory scales them per character. */
export const BODY = {
    hipsHeight: 0.8,
    spineOffset: 0.08,
    chestOffset: 0.14,
    neckOffset: 0.2,
    headOffset: 0.05,
    headRadius: 0.238,
    headCenter: 0.19,
    shoulderX: 0.19,
    shoulderY: 0.15,
    upperArm: 0.2,
    foreArm: 0.17,
    hipX: 0.085,
    hipY: -0.06,
    thigh: 0.33,
    shin: 0.31,
    ankle: 0.1,
};

/** Face / accessory nodes that the runtime drives in addition to the skeleton. */
export const FACE_NODES = ["eyeL", "eyeR", "browL", "browR", "mouth", "hairTail", "gripL", "gripR", "medal", "bib"] as const;
export type FaceNodeName = (typeof FACE_NODES)[number];

export const MOUTH_VARIANTS = ["smile", "grin", "open", "frown", "o", "flat", "grit", "gasp"] as const;
export type MouthVariant = (typeof MOUTH_VARIANTS)[number];
