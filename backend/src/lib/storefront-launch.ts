import type { RequestHandler } from 'express';

/** Midnight in Algeria on 5 December 2026. Keep the frontend cutoff in sync. */
export const DEFAULT_LAUNCH_AT = '2026-12-05T00:00:00+01:00';

export function launchDeadline(): number {
  const configured = Date.parse(process.env.STOREFRONT_LAUNCH_AT ?? DEFAULT_LAUNCH_AT);
  return Number.isFinite(configured) ? configured : Date.parse(DEFAULT_LAUNCH_AT);
}

export function storefrontIsClosed(now = Date.now()): boolean {
  return now < launchDeadline();
}

export const launchStatus: RequestHandler = (_req, res) => {
  const now = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ serverNow: now, opensAt: new Date(launchDeadline()).toISOString(), open: !storefrontIsClosed(now) });
};

export const storefrontLaunchGate: RequestHandler = (_req, res, next) => {
  if (!storefrontIsClosed()) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Retry-After', new Date(launchDeadline()).toUTCString());
  res.status(503).json({ error: 'La boutique ouvre le 5 décembre. Gardez la surprise !', code: 'storefront_not_open', opensAt: new Date(launchDeadline()).toISOString() });
};
