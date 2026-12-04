import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { settingsRouter } from '../dist/routes/settings.js';
import { shopRouter } from '../dist/routes/storefront.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { errorHandler } from '../dist/middleware/error.js';

test('announcement rotation saves three messages and duration, supports legacy text, and hides every message when disabled', async () => {
  let settings = { id: 1, storeName: 'Eclora', contactEmail: 'test@example.com', contactPhone: '', address: '', announcementText: 'Annonce existante', announcementTexts: [], announcementInterval: 6, announcementEnabled: true, freeShippingThreshold: 0, payCod: true, payBaridimob: false, payCib: false, instagram: '', facebook: '', tiktok: '', pages: {}, countdownEnabled: true, maintenanceMode: false };
  const originals = { upsert: prisma.storeSettings.upsert, user: prisma.adminUser.findUnique, banners: prisma.banner.findMany, sections: prisma.homeSection.findMany };
  prisma.storeSettings.upsert = async ({ update }) => { settings = { ...settings, ...update }; return settings; };
  prisma.adminUser.findUnique = async ({ where }) => ({ id: where.id, isActive: true, role: where.id === 'owner' ? 'OWNER' : 'EDITOR' });
  prisma.banner.findMany = async () => []; prisma.homeSection.findMany = async () => [];
  const app = express(); app.use(express.json()); app.use('/admin/settings', requireAdmin, settingsRouter); app.use('/shop', shopRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Authorization: `Bearer ${signToken({ id: 'owner' })}`, 'Content-Type': 'application/json' };
  const basic = { storeName: 'Eclora', contactEmail: 'test@example.com', contactPhone: '', address: '', announcementText: 'Annonce existante', announcementEnabled: true, freeShippingThreshold: 0, payments: { COD: true, BARIDIMOB: false, CIB: false }, socials: { instagram: '', facebook: '', tiktok: '' }, maintenanceMode: false };
  const save = (extra, auth = headers) => fetch(base + '/admin/settings', { method: 'PUT', headers: auth, body: JSON.stringify({ ...basic, ...extra }) });
  try {
    const legacy = await (await fetch(base + '/shop/settings')).json(); assert.deepEqual(legacy.announcementTexts, ['Annonce existante']); assert.equal(legacy.announcementInterval, 6);
    const messages = ['Livraison dans toute l’Algérie', 'Découvrez nos nouveautés', 'Bienvenue chez Eclora'];
    assert.equal((await save({ announcementTexts: messages }, { ...headers, Authorization: `Bearer ${signToken({ id: 'editor' })}` })).status, 403);
    const response = await save({ announcementTexts: messages, announcementInterval: 6 }); assert.equal(response.status, 200); const result = await response.json(); assert.deepEqual(result.announcementTexts, messages); assert.equal(result.announcementText, messages[0]);
    const home = await (await fetch(base + '/shop/home')).json(); assert.deepEqual(home.announcementTexts, messages); assert.equal(home.announcementInterval, 6); assert.equal(home.announcement, messages[0]);
    assert.equal((await save({ announcementTexts: ['  Premier  ', '', 'Troisième'], announcementInterval: 2 })).status, 200); assert.deepEqual(settings.announcementTexts, ['Premier', 'Troisième']); assert.equal(settings.announcementInterval, 2);
    for (const extra of [{ announcementTexts: ['a','b','c','d'] }, { announcementTexts: ['x'.repeat(121)] }, { announcementInterval: 0 }, { announcementInterval: 61 }, { announcementInterval: 1.5 }, { announcementInterval: '6' }]) assert.equal((await save(extra)).status, 400);
    // An older payment/settings tab must not erase the rotation fields it lacks.
    await save({}); assert.deepEqual(settings.announcementTexts, ['Premier', 'Troisième']); assert.equal(settings.announcementInterval, 2);
    await save({ announcementEnabled: false }); const hidden = await (await fetch(base + '/shop/settings')).json(); assert.equal(hidden.announcementText, ''); assert.deepEqual(hidden.announcementTexts, []); assert.deepEqual((await (await fetch(base + '/shop/home')).json()).announcementTexts, []);
    await save({ announcementTexts: ['Une seule annonce'], announcementInterval: 6 }); assert.deepEqual((await (await fetch(base + '/shop/settings')).json()).announcementTexts, ['Une seule annonce']);
    await save({ announcementTexts: [] }); const empty = await (await fetch(base + '/shop/settings')).json(); assert.deepEqual(empty.announcementTexts, []); assert.equal(empty.announcementText, '');
    assert.equal(settings.payCod, true); assert.equal(settings.countdownEnabled, true); assert.deepEqual(settings.pages, {});
  } finally {
    prisma.storeSettings.upsert = originals.upsert; prisma.adminUser.findUnique = originals.user; prisma.banner.findMany = originals.banners; prisma.homeSection.findMany = originals.sections;
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
  }
});
