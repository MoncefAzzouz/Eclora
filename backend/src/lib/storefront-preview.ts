import jwt from 'jsonwebtoken';
import type { Response } from 'express';
import { env } from './env.js';
import { prisma } from './prisma.js';

export const PREVIEW_COOKIE = 'eclora-storefront-preview';
const audience = 'eclora-storefront-preview';
const cookieOptions = (res: Response) => ({ httpOnly: true, secure: env.isProd || res.req.secure, sameSite: 'lax' as const, path: '/' });

export function startStorefrontPreview(res: Response, ownerId: string) {
  const token = jwt.sign({ sub: ownerId, typ: 'storefront-preview' }, env.jwtSecret, {
    algorithm: 'HS256', audience, issuer: 'eclora', expiresIn: '8h',
  });
  res.cookie(PREVIEW_COOKIE, token, { ...cookieOptions(res), maxAge: 8 * 60 * 60 * 1000 });
  res.setHeader('Cache-Control', 'private, no-store');
}

export function endStorefrontPreview(res: Response) {
  res.clearCookie(PREVIEW_COOKIE, cookieOptions(res));
  res.setHeader('Cache-Control', 'private, no-store');
}

export async function hasStorefrontPreview(cookieHeader = ''): Promise<boolean> {
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${PREVIEW_COOKIE}=`));
  if (!cookie) return false;
  try {
    const token = decodeURIComponent(cookie.slice(PREVIEW_COOKIE.length + 1));
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'], audience, issuer: 'eclora' });
    if (typeof payload === 'string' || payload.typ !== 'storefront-preview' || typeof payload.sub !== 'string') return false;
    const user = await prisma.adminUser.findUnique({ where: { id: payload.sub }, select: { isActive: true, role: true } });
    return user?.isActive === true && user.role === 'OWNER';
  } catch {
    return false;
  }
}
