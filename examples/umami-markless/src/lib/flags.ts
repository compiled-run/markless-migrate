/**
 * Whether a flag key is listed in FEATURE_FLAGS, a comma-separated list of enabled flags,
 * e.g. `FEATURE_FLAGS=example,other`. Whitespace and case are ignored.
 *
 * The original also declares its flags here with the Vercel Flags SDK, for the Vercel Flags Explorer.
 * It declares none at this commit, and the SDK runs only on Next.js, so that half is left out.
 */
export function isFeatureEnabled(key: string): boolean {
  return (process.env.FEATURE_FLAGS ?? '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(key.toLowerCase());
}
