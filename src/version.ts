/** This copy of the app's deploy, and a check for a newer one. */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

/**
 * True when a newer version of the app has been deployed than the one running now.
 * A home-screen app can sit suspended for days with old code in memory; this lets it notice.
 */
export async function newerBuildDeployed(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  try {
    const r = await fetch('/version.json', { cache: 'no-store' });
    if (!r.ok) return false;
    const { build } = (await r.json()) as { build?: string };
    return Boolean(build) && build !== BUILD_ID;
  } catch {
    return false; // offline: keep playing this copy
  }
}
