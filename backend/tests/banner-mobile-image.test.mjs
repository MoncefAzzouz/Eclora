import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { bannersRouter } from '../dist/routes/content.js';
import { shopRouter } from '../dist/routes/storefront.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { errorHandler } from '../dist/middleware/error.js';

test('mobile banner artwork persists, reaches the storefront, and can be removed without changing desktop artwork', async t => {
  const mock = (model, method, replacement) => {
    const original = model[method]; model[method] = replacement;
    t.after(() => { model[method] = original; });
  };
  let banner;
  mock(prisma.adminUser, 'findUnique', async () => ({ id: 'owner', role: 'OWNER', isActive: true }));
  mock(prisma.banner, 'count', async () => 0);
  mock(prisma.banner, 'create', async ({ data }) => (banner = { id: 'banner', ...data }));
  mock(prisma.banner, 'update', async ({ data }) => {
    banner = { ...banner, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
    return banner;
  });
  mock(prisma.banner, 'findMany', async () => banner ? [banner] : []);
  mock(prisma.homeSection, 'findMany', async () => []);
  mock(prisma.storeSettings, 'upsert', async () => ({ id: 1, pages: {}, reductions: {} }));
  const app = express(); app.use(express.json());
  app.use('/admin/banners', requireAdmin, bannersRouter); app.use('/shop', shopRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Authorization: `Bearer ${signToken({ id: 'owner' })}`, 'Content-Type': 'application/json' };
  const input = { placement: 'HERO', title: 'Lancement', imageUrl: '/uploads/desktop.webp', mobileImageUrl: '/uploads/mobile.webp', link: '/shop/tout-les-produit' };
  const save = (body, method = 'PUT') => fetch(base + '/admin/banners' + (method === 'POST' ? '' : '/banner'), { method, headers, body: JSON.stringify(body) });
  let response = await save(input, 'POST');
  assert.equal(response.status, 201); assert.equal((await response.json()).mobileImageUrl, input.mobileImageUrl);
  const home = await (await fetch(base + '/shop/home')).json();
  assert.equal(home.banners.hero[0].mobileImageUrl, input.mobileImageUrl);
  assert.equal(home.banners.hero[0].imageUrl, input.imageUrl);
  assert.equal(home.banners.hero[0].link, input.link);
  // Older open admin forms must not erase artwork they do not know about.
  const { mobileImageUrl, ...legacy } = input;
  assert.equal((await save(legacy)).status, 200);
  assert.equal(banner.mobileImageUrl, mobileImageUrl);
  response = await save({ ...input, mobileImageUrl: 'https://cdn.example.com/mobile.webp' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).mobileImageUrl, 'https://cdn.example.com/mobile.webp');
  for (const invalid of ['not-an-image-url', 'javascript:alert(1)']) {
    assert.equal((await save({ ...input, mobileImageUrl: invalid })).status, 400);
    assert.equal(banner.mobileImageUrl, 'https://cdn.example.com/mobile.webp');
  }
  for (const clear of ['', null]) {
    response = await save({ ...input, mobileImageUrl: clear });
    assert.equal(response.status, 200);
    const cleared = await response.json();
    assert.equal(cleared.mobileImageUrl, undefined);
    assert.equal(cleared.imageUrl, input.imageUrl);
    assert.equal((await (await fetch(base + '/shop/home')).json()).banners.hero[0].mobileImageUrl, undefined);
  }
  assert.equal((await fetch(base + '/admin/banners/banner', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })).status, 401);
});
