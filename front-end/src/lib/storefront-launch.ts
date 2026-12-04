/** 10:00 AM in Algeria on 5 December 2026. Keep the API cutoff in sync. */
export const DEFAULT_LAUNCH_AT = '2026-12-05T10:00:00+01:00';

export function launchDeadline(): number {
  const configured = Date.parse(process.env.STOREFRONT_LAUNCH_AT ?? DEFAULT_LAUNCH_AT);
  return Number.isFinite(configured) ? configured : Date.parse(DEFAULT_LAUNCH_AT);
}

export function storefrontIsClosed(now = Date.now()): boolean {
  return now < launchDeadline();
}
