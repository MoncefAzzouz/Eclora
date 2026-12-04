/** 10:00 AM in Algeria on 5 December 2026. Keep the API cutoff in sync. */
export const DEFAULT_LAUNCH_AT = '2026-12-05T10:00:00+01:00';

export function launchDeadline(): number {
  const configured = Date.parse(process.env.STOREFRONT_LAUNCH_AT ?? DEFAULT_LAUNCH_AT);
  return Number.isFinite(configured) ? configured : Date.parse(DEFAULT_LAUNCH_AT);
}

export function storefrontIsClosed(now = Date.now()): boolean {
  return now < launchDeadline();
}

export async function launchState(cookieHeader = ''): Promise<{ serverNow: number; opensAt: string; open: boolean }> {
  const now = Date.now();
  const fallback = { serverNow: now, opensAt: new Date(launchDeadline()).toISOString(), open: !storefrontIsClosed(now) };
  if (fallback.open) return fallback;
  const origin = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000').replace(/\/api\/?$/, '').replace(/\/$/, '');
  try {
    const response = await fetch(`${origin}/api/launch`, { headers: { Cookie: cookieHeader }, cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (!response.ok) return fallback;
    const data = await response.json();
    if (typeof data.open !== 'boolean' || !Number.isFinite(data.serverNow) || !Number.isFinite(Date.parse(data.opensAt))) return fallback;
    return { serverNow: data.serverNow, opensAt: data.opensAt, open: data.open };
  } catch {
    // An unavailable settings service must not accidentally reveal the shop.
    return fallback;
  }
}
