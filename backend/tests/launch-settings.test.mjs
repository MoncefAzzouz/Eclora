import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { settingsRouter } from '../dist/routes/settings.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { launchDeadline, launchStatus, storefrontLaunchGate } from '../dist/lib/storefront-launch.js';
import { errorHandler } from '../dist/middleware/error.js';

test('only managers can persist the countdown switch; all public routes follow it immediately', async (t) => {
  let settings = { id: 1, countdownEnabled: true, pages: {}, contactPhone: '', payCod: true };
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  delete process.env.STOREFRONT_LAUNCH_AT;
  const cutoff = launchDeadline();
  let now = cutoff - 3_600_000;
  t.mock.method(Date, 'now', () => now);
  const originalFind = prisma.storeSettings.findUnique, originalUpsert = prisma.storeSettings.upsert, originalUser = prisma.adminUser.findUnique;
  prisma.storeSettings.findUnique = async () => settings;
  prisma.storeSettings.upsert = async ({ update }) => { settings = { ...settings, ...update }; return settings; };
  prisma.adminUser.findUnique = async ({ where }) => ({ id: where.id, isActive: true, role: where.id === 'owner' ? 'OWNER' : where.id === 'admin' ? 'ADMIN' : 'EDITOR' });
  const app = express(); app.use(express.json());
  app.get('/api/launch', launchStatus);
  app.use('/api/shop', storefrontLaunchGate);
  app.get('/api/shop/products', (_req, res) => res.json([]));
  let writes = 0;
  app.post('/api/shop/orders', (_req, res) => { writes++; res.json({ ok: true }); });
  app.use('/settings', requireAdmin, settingsRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = (id = 'owner') => ({ Authorization: `Bearer ${signToken({ id })}`, 'Content-Type': 'application/json' });
  const save = (body, headers = auth()) => fetch(base + '/settings/launch', { method: 'PUT', headers, body: JSON.stringify(body) });
  const state = async () => (await fetch(base + '/api/launch')).json();
  try {
    assert.equal((await fetch(base + '/settings/launch')).status, 401);
    assert.equal((await save({ enabled: false }, { 'Content-Type': 'application/json' })).status, 401);
    assert.equal((await fetch(base + '/settings/launch', { headers: auth('editor') })).status, 403);
    assert.equal((await save({ enabled: false }, auth('editor'))).status, 403);
    assert.equal((await save({ enabled: 'false' })).status, 400);
    assert.equal((await save({ enabled: false, payCod: false })).status, 400);
    assert.equal((await state()).open, false);
    assert.equal((await fetch(base + '/api/shop/orders', { method: 'POST' })).status, 503);
    assert.equal(writes, 0);
    const disabled = await save({ enabled: false });
    assert.equal(disabled.status, 200);
    assert.equal((await disabled.json()).enabled, false);
    assert.equal((await (await fetch(base + '/settings/launch', { headers: auth() })).json()).enabled, false);
    assert.equal((await state()).open, true);
    assert.equal((await fetch(base + '/api/shop/products')).status, 200);
    assert.equal((await fetch(base + '/api/shop/orders', { method: 'POST' })).status, 200);
    assert.equal(writes, 1); assert.equal(settings.payCod, true); assert.deepEqual(settings.pages, {});
    // Saving an older general-settings form cannot undo this independent switch.
    const general = { storeName: 'Eclora', contactEmail: 'test@example.com', contactPhone: '', address: '', announcementText: '', announcementEnabled: true, freeShippingThreshold: 0, payments: { COD: true, BARIDIMOB: false, CIB: false }, socials: { instagram: '', facebook: '', tiktok: '' }, maintenanceMode: false };
    assert.equal((await fetch(base + '/settings', { method: 'PUT', headers: auth(), body: JSON.stringify(general) })).status, 200);
    assert.equal(settings.countdownEnabled, false);
    assert.equal((await save({ enabled: true }, auth('admin'))).status, 200);
    assert.equal((await state()).open, false);
    assert.equal((await fetch(base + '/api/shop/products')).status, 503);
    now = cutoff;
    assert.equal((await state()).open, true);
    assert.equal((await fetch(base + '/api/shop/products')).status, 200);
  } finally {
    prisma.storeSettings.findUnique = originalFind; prisma.storeSettings.upsert = originalUpsert; prisma.adminUser.findUnique = originalUser;
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT;
    else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});
