/**
 * The test build's URL flags (?bot=1&quality=low&manual=1...). Call sites read
 * `__PP_DEBUG__ ? query("bot") : null`, so a release build holds neither the flags nor their names.
 */
export function query(name: string): string | null {
    return __PP_DEBUG__ && typeof location !== "undefined" ? new URLSearchParams(location.search).get(name) : null;
}
