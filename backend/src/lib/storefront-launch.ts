import type { RequestHandler } from 'express';
import { prisma } from './prisma.js';
import { handler } from './http.js';
import { hasStorefrontPreview } from './storefront-preview.js';

/** 10:00 AM in Algeria on 5 December 2026. Keep the frontend cutoff in sync. */
export const DEFAULT_LAUNCH_AT = '2026-12-05T10:00:00+01:00';

export function launchDeadline(): number {
  const configured = Date.parse(process.env.STOREFRONT_LAUNCH_AT ?? DEFAULT_LAUNCH_AT);
  return Number.isFinite(configured) ? configured : Date.parse(DEFAULT_LAUNCH_AT);
}

export function storefrontIsClosed(now = Date.now()): boolean {
  return now < launchDeadline();
}

export async function launchState(cookieHeader = '') {
  const now = Date.now();
  const opensAt = new Date(launchDeadline()).toISOString();
  // Once the scheduled opening has passed, no setting can close the shop again.
  if (!storefrontIsClosed(now)) return { serverNow: now, opensAt, open: true };
  if (await hasStorefrontPreview(cookieHeader)) return { serverNow: now, opensAt, open: true };
  const settings = await prisma.storeSettings.findUnique({ where: { id: 1 }, select: { countdownEnabled: true } });
  return { serverNow: now, opensAt, open: settings?.countdownEnabled === false };
}

export const launchStatus: RequestHandler = handler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json(await launchState(req.headers.cookie));
});

export const storefrontLaunchGate: RequestHandler = handler(async (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const state = await launchState(req.headers.cookie);
  if (state.open) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Retry-After', new Date(launchDeadline()).toUTCString());
  res.status(503).json({ error: 'La boutique ouvre le 5 décembre. Gardez la surprise !', code: 'storefront_not_open', opensAt: new Date(launchDeadline()).toISOString() });
});
