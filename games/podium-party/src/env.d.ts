/**
 * True in development and in test builds, false in anything a player installs (see vite.config.ts).
 * Wrap every debug hook, URL flag and bot in a plain `if (__PP_DEBUG__)` or `__PP_DEBUG__ ? a : b`,
 * so the release build drops the code instead of merely never reaching it.
 */
declare const __PP_DEBUG__: boolean;
/** package.json's version. */
declare const __PP_VERSION__: string;
