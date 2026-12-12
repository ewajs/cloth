/** Where a message comes from; printed in brackets first, as in Lux Studio (`[engine] ...`). */
export type LogArea = 'app' | 'engine' | 'render' | 'state' | 'drag' | 'ui' | 'share';

let debugEnabled = false;

/** Turns debug messages on (the `?debug` URL switch). Info, warnings and errors always print. */
export function setDebugLogging(enabled: boolean): void {
  debugEnabled = enabled;
}

/**
 * The app's only way to the console. `debug` is for each step at the edges (an engine loading, a
 * garment rebuilt, a grab), once per action and never per frame; `info` for rare notable events;
 * `warn` when something is skipped but the demo carries on; `error` when something fails. Browser
 * tests fail on any unexpected warning or error, so failures are never silent.
 */
export const log = {
  debug(area: LogArea, message: string, ...data: unknown[]): void {
    if (debugEnabled) console.debug(`[${area}] ${message}`, ...data);
  },
  info(area: LogArea, message: string, ...data: unknown[]): void {
    console.info(`[${area}] ${message}`, ...data);
  },
  warn(area: LogArea, message: string, ...data: unknown[]): void {
    console.warn(`[${area}] ${message}`, ...data);
  },
  error(area: LogArea, message: string, ...data: unknown[]): void {
    console.error(`[${area}] ${message}`, ...data);
  },
};
