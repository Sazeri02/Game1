/**
 * A browser writes a WebM as it goes and never goes back to say how long it was, so players show no
 * length and will not wind it on. This says so, in the one place the format keeps it: a Duration in
 * the segment's Info. (An MP4 needs none of this.)
 */
export async function withLength(film: Blob, seconds: number): Promise<Blob> {
    // the headers come first, and are small
    const head = new Uint8Array(await film.slice(0, 4096).arrayBuffer());
    const at = find(head, [0x15, 0x49, 0xa9, 0x66]);
    if (at < 0) return film;
    const size = readSize(head, at + 4);
    if (!size || size.value > 2000) return film;
    const body = at + 4 + size.length;
    const end = body + size.value;
    const info = head.subarray(body, end);
    // Duration, 8 bytes: a float, in units of the TimestampScale (a millisecond, as every browser writes it)
    if (find(info, [0x44, 0x89]) >= 0) return film;
    const more = new Uint8Array(11);
    more.set([0x44, 0x89, 0x88]);
    new DataView(more.buffer).setFloat64(3, seconds * 1000);
    const length = size.value + more.length;
    // the size again, in eight bytes, which is always enough
    const wide = new Uint8Array(8);
    new DataView(wide.buffer).setUint32(4, length);
    wide[0] = 0x01;
    return new Blob([head.slice(0, at + 4), wide, info.slice(), more, film.slice(end)], { type: film.type });
}

function find(bytes: Uint8Array, want: readonly number[]): number {
    for (let i = 0; i + want.length <= bytes.length; i++) if (want.every((b, k) => bytes[i + k] === b)) return i;
    return -1;
}

/** An EBML size: the first set bit says how many bytes it takes. */
function readSize(bytes: Uint8Array, at: number): { value: number; length: number } | null {
    const first = bytes[at];
    if (!first) return null;
    const length = Math.clz32(first) - 23;
    let value = first & ((1 << (8 - length)) - 1);
    for (let i = 1; i < length; i++) value = value * 256 + bytes[at + i];
    return { value, length };
}
