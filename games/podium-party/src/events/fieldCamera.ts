import { Vector3 } from "../engine/babylon";
import type { Shot } from "../core/camera";

/** Broadcast tracking shot for the field events. Start behind the action,
 * arc into profile over the apex and look down into the marked field on descent.
 * The slight horizontal lead keeps the current record line in frame. */
export function fieldTracking(p: Vector3, speedY: number, wide = 0): Required<Shot> {
    const u = Math.min(1, Math.max(0, (14 - speedY) / 30));
    const swing = u * u * (3 - 2 * u);
    const down = Math.min(1, Math.max(0, -speedY / 16));
    const rise = Math.sin(Math.PI * swing);
    return {
        position: new Vector3(p.x - 6.1 + 4.7 * swing, Math.max(2.25, p.y + 1.3 - 1.97 * rise + 1.4 * down), p.z + 5.7 + 2.2 * down + wide),
        target: new Vector3(p.x + 1.3 + 1.2 * swing, Math.max(0.28, p.y - 0.2 - 0.82 * down), p.z),
        fov: 0.62 + 0.094 * rise - 0.067 * down,
    };
}
