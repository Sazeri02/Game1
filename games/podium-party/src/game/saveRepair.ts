/**
 * Reads a save the way a careful archivist would: every field is checked on its own, whatever is
 * sound is kept, whatever is not goes back to its default and is named in the report. A missing
 * field is not damage (an older version of the game never wrote it); a wrong one is.
 *
 * Pure logic, no browser: tests/save.test.ts feeds it all sorts of nonsense.
 */

/** Checks one value. Returns the sound value, or calls `bad` and returns the default. */
export type Check<T> = (v: unknown, def: T, bad: (where: string) => void) => T;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const number =
    (min = -Infinity, max = Infinity): Check<number> =>
    (v, def, bad) => {
        if (typeof v === "number" && isFinite(v) && v >= min && v <= max) return v;
        bad("");
        return def;
    };

export const count: Check<number> = (v, def, bad) => {
    if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return v;
    bad("");
    return def;
};

export const flag: Check<boolean> = (v, def, bad) => {
    if (typeof v === "boolean") return v;
    bad("");
    return def;
};

export const text =
    (max: number, pattern?: RegExp): Check<string> =>
    (v, def, bad) => {
        if (typeof v === "string" && v.length <= max && (!pattern || pattern.test(v))) return v;
        bad("");
        return def;
    };

export const oneOf =
    <T extends string | number>(...of: readonly T[]): Check<T> =>
    (v, def, bad) => {
        if (of.includes(v as T)) return v as T;
        bad("");
        return def;
    };

/** A colour as the game writes them. */
export const colour = text(7, /^#[0-9a-f]{6}$/i);

/** An object with known fields. Unknown ones are dropped without a word. */
export const shape =
    <T extends object>(fields: { [K in keyof T]-?: Check<any> }, optional: readonly (keyof T)[] = []): Check<T> =>
    (v, def, bad) => {
        if (!isObject(v)) {
            bad("");
            return def;
        }
        const out = {} as T;
        for (const k of Object.keys(fields) as (keyof T & string)[]) {
            if (v[k] === undefined) {
                if (def?.[k] !== undefined || !optional.includes(k)) out[k] = def?.[k];
                continue;
            }
            const before = def?.[k];
            const got = fields[k](v[k], before, (w) => bad(w ? `${k}.${w}` : k));
            if (got !== undefined) out[k] = got;
        }
        return out;
    };

/** A dictionary: entries under an unknown key, or with a wrong value, are dropped one by one. */
export const dict =
    <T>(keys: readonly string[] | RegExp, value: Check<T | undefined>): Check<Partial<Record<string, T>>> =>
    (v, def, bad) => {
        if (!isObject(v)) {
            bad("");
            return def ?? {};
        }
        const out: Partial<Record<string, T>> = {};
        for (const [k, x] of Object.entries(v)) {
            if (!(keys instanceof RegExp ? keys.test(k) : keys.includes(k)) || k === "__proto__") {
                bad(k);
                continue;
            }
            let ok = true;
            const got = value(x, undefined, (w) => {
                ok = false;
                bad(w ? `${k}.${w}` : k);
            });
            if (ok && got !== undefined) out[k] = got;
        }
        return out;
    };

export const list =
    <T>(value: Check<T | undefined>, max = 200): Check<T[]> =>
    (v, def, bad) => {
        if (!Array.isArray(v)) {
            bad("");
            return def ?? [];
        }
        const out: T[] = [];
        for (const [i, x] of v.slice(0, max).entries()) {
            let ok = true;
            const got = value(x, undefined, (w) => {
                ok = false;
                bad(w ? `${i}.${w}` : String(i));
            });
            if (ok && got !== undefined) out.push(got);
        }
        return out;
    };

/** All or nothing: one wrong part and the whole value goes back to its default. */
export const whole =
    <T>(value: Check<any>): Check<T | null> =>
    (v, def, bad) => {
        if (v === null) return null;
        let ok = true;
        const got = value(v, undefined, () => (ok = false));
        if (ok) return got as T;
        bad("");
        return def ?? null;
    };

/** Like `whole`, but the value must also satisfy a rule. */
export const rule =
    <T>(value: Check<T>, ok: (v: T) => boolean): Check<T> =>
    (v, def, bad) => {
        let sound = true;
        const got = value(v, def, (w) => {
            sound = false;
            bad(w);
        });
        // (what was mended has to satisfy it as well: a list of four with a bad one dropped is three)
        if (got !== undefined && got !== null && ok(got)) return got;
        if (sound) bad("");
        return def;
    };
