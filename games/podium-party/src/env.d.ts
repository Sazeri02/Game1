/**
 * True in development and in test builds, false in anything a player installs (see vite.config.ts).
 * Wrap every debug hook, URL flag and bot in a plain `if (__PP_DEBUG__)` or `__PP_DEBUG__ ? a : b`,
 * so the release build drops the code instead of merely never reaching it.
 */
declare const __PP_DEBUG__: boolean;
/** package.json's version. */
declare const __PP_VERSION__: string;
/**
 * True in the demo's build. Behind a plain `if (__PP_DEMO__)`, like the switch above. Whatever is filed
 * under an event the demo has not got leaves by itself (scripts/demo.mjs).
 */
declare const __PP_DEMO__: boolean;
/** The full game's page on Steam. */
declare const __PP_STORE__: string;
/** Where the demo's feedback form may send to, if anywhere. */
declare const __PP_FEEDBACK__: string | null;
