/** A seeded Math.random for the length of `fn`, so a test that rolls dice always rolls the same ones. */
export function seeded<T>(seed: number, fn: () => T): T {
    const real = Math.random;
    let s = seed >>> 0;
    Math.random = () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
        return fn();
    } finally {
        Math.random = real;
    }
}

/** An in-memory localStorage; `full` makes every write fail, as a browser with no room does. */
export class MemoryStorage {
    public readonly map = new Map<string, string>();
    public full = false;
    public get length(): number {
        return this.map.size;
    }
    public key(i: number): string | null {
        return Array.from(this.map.keys())[i] ?? null;
    }
    public getItem(k: string): string | null {
        return this.map.get(k) ?? null;
    }
    public setItem(k: string, v: string): void {
        if (this.full) throw new Error("QuotaExceededError");
        this.map.set(k, String(v));
    }
    public removeItem(k: string): void {
        this.map.delete(k);
    }
    public clear(): void {
        this.map.clear();
    }
}
