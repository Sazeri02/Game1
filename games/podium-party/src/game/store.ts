/**
 * Where saves live. The game only ever asks for a named slot's text: in a browser that is
 * localStorage; the desktop build gives it files in the player's data folder (src/platform).
 * `write` is all or nothing and says whether it worked.
 */
export interface Store {
    read(slot: string): string | null;
    write(slot: string, text: string): boolean;
    remove(slot: string): void;
    slots(): string[];
}

/** localStorage: replacing a key either happens or does not, so a slot is never half written. */
export class BrowserStore implements Store {
    public read(slot: string): string | null {
        try {
            return localStorage.getItem(slot);
        } catch {
            return null;
        }
    }

    public write(slot: string, text: string): boolean {
        try {
            localStorage.setItem(slot, text);
            return true;
        } catch {
            return false;
        }
    }

    public remove(slot: string): void {
        try {
            localStorage.removeItem(slot);
        } catch {
            // nothing to remove from
        }
    }

    public slots(): string[] {
        try {
            return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(Boolean);
        } catch {
            return [];
        }
    }
}
