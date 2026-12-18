/**
 * Optional pre-configured defaults for distributing a ready-to-use APK.
 * Prefer setting EXPO_PUBLIC_SCRIPT_URL and EXPO_PUBLIC_API_SECRET in `.env.local`
 * (which is gitignored) so live endpoints stay out of public version control.
 */
export const DEFAULT_SCRIPT_URL = (process.env.EXPO_PUBLIC_SCRIPT_URL ?? '').trim();
export const DEFAULT_API_SECRET = (process.env.EXPO_PUBLIC_API_SECRET ?? '').trim();
