import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../dist/lib/prisma.js';
import { env } from '../dist/lib/env.js';
import { authRouter } from '../dist/routes/auth.js';
import { signToken } from '../dist/middleware/auth.js';
import { launchDeadline, launchStatus, storefrontLaunchGate } from '../dist/lib/storefront-launch.js';
import { PREVIEW_COOKIE } from '../dist/lib/storefront-preview.js';
import { errorHandler } from '../dist/middleware/error.js';

test('private preview requires the active owner, opens only that browser, and never grants admin access', async (t) => {
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  delete process.env.STOREFRONT_LAUNCH_AT;
  t.mock.method(Date, 'now', () => launchDeadline() - 60_000);
  let ownerActive = true, ownerRole = 'OWNER';
  const originalFind = prisma.storeSettings.findUnique, originalUser = prisma.adminUser.findUnique, originalUserThrow = prisma.adminUser.findUniqueOrThrow;
  prisma.storeSettings.findUnique = async () => ({ countdownEnabled: true });
  prisma.adminUser.findUnique = async ({ where }) => ({ id: where.id, name: 'Owner', email: 'owner@example.com', isActive: where.id === 'owner' ? ownerActive : true, role: where.id === 'owner' ? ownerRole : 'ADMIN' });
  prisma.adminUser.findUniqueOrThrow = async ({ where }) => prisma.adminUser.findUnique({ where });
  const app = express(); app.use(express.json()); app.use('/auth', authRouter);
  app.get('/api/launch', launchStatus); app.use('/api/shop', storefrontLaunchGate);
  app.get('/api/shop/products', (_req, res) => res.json([])); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = (id = 'owner') => ({ Authorization: `Bearer ${signToken({ id })}` });
  const getState = async (Cookie) => (await fetch(base + '/api/launch', { headers: Cookie ? { Cookie } : {} })).json();
  try {
    assert.equal((await fetch(base + '/auth/preview', { method: 'POST' })).status, 401);
    assert.equal((await fetch(base + '/auth/preview', { method: 'POST', headers: auth('admin') })).status, 403);
    const started = await fetch(base + '/auth/preview', { method: 'POST', headers: auth() });
    assert.equal(started.status, 200);
    const setCookie = started.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Lax/); assert.match(setCookie, /Max-Age=28800/);
    const Cookie = setCookie.split(';')[0];
    assert.equal((await getState()).open, false);
    assert.equal((await getState(Cookie)).open, true);
    assert.equal((await fetch(base + '/api/shop/products', { headers: { Cookie } })).status, 200);
    assert.equal((await fetch(base + '/api/shop/products')).status, 503);
    const response = await fetch(base + '/api/launch', { headers: { Cookie } });
    assert.match(response.headers.get('cache-control'), /private.*no-store/);
    const token = Cookie.slice(PREVIEW_COOKIE.length + 1);
    assert.equal((await fetch(base + '/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status, 401);
    // Ordinary admin/customer tokens and invented cookie flags are not preview sessions.
    for (const value of ['true', '1', signToken({ id: 'owner' }), jwt.sign({ sub: 'owner', typ: 'client' }, env.jwtSecret)]) {
      assert.equal((await getState(`${PREVIEW_COOKIE}=${value}`)).open, false);
    }
    const expired = jwt.sign({ sub: 'owner', typ: 'storefront-preview', exp: Math.floor(Date.now() / 1000) - 1 }, env.jwtSecret, { audience: 'eclora-storefront-preview', issuer: 'eclora' });
    assert.equal((await getState(`${PREVIEW_COOKIE}=${expired}`)).open, false);
    const signatureStart = Cookie.lastIndexOf('.') + 1;
    const tampered = Cookie.slice(0, signatureStart) + (Cookie[signatureStart] === 'a' ? 'b' : 'a') + Cookie.slice(signatureStart + 1);
    assert.equal((await getState(tampered)).open, false);
    ownerActive = false; assert.equal((await getState(Cookie)).open, false);
    ownerActive = true; ownerRole = 'ADMIN'; assert.equal((await getState(Cookie)).open, false);
    ownerRole = 'OWNER'; assert.equal((await getState(Cookie)).open, true);
    const ended = await fetch(base + '/auth/preview', { method: 'DELETE', headers: { Cookie } });
    assert.equal(ended.status, 204); assert.match(ended.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
  } finally {
    prisma.storeSettings.findUnique = originalFind; prisma.adminUser.findUnique = originalUser; prisma.adminUser.findUniqueOrThrow = originalUserThrow;
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT; else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});
