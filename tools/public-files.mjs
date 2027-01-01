// What of Forge never goes into the public copy. Used by tools/export-public.mjs, which builds that copy, and by server/changes.js, which
// lists what waits to be published. Personal facts inside a file are a different matter: the export looks for those itself.

/**
 * The days whose lesson belongs to the public sample programme. It is a fixed list on purpose: lessons are written from the learner's profile,
 * so a new one stays on this computer. Nobody needs it in the sample, Forge writes missing days by itself.
 */
export const SAMPLE_DAYS = new Set([1, 2, 3, 4, 5, 6, 8, 9, 10, 29, 30, 31, 34, 35, 36, 38, 40, 50, 71, 72, 73, 74, 75]);

/** file: a path as git gives it. withReference: the reference solutions may go along. */
export function staysHere(file, { withReference = false } = {}) {
  if (/^curriculum\/(?:days\/_rejected|overrides)\//.test(file)) return true; // lessons that were thrown out, and follow-ups to the learner's own mistakes
  if (/^curriculum\/reference\//.test(file)) return !withReference;
  const day = file.match(/^curriculum\/(?:days\/day-|src\/day_)(\d+)\./);
  return !!day && !SAMPLE_DAYS.has(Number(day[1]));
}
