import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { settingsRouter } from '../dist/routes/settings.js';
import { shopRouter } from '../dist/routes/storefront.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { errorHandler } from '../dist/middleware/error.js';
import { defaultReductions, effectivePrice, basePriceBounds } from '../dist/lib/reductions.js';

test('reductions persist independently, reach public prices, and govern authoritative checkout and delivery', async (t) => {
  const mock = (model, method, replacement) => { const original = model[method]; model[method] = replacement; t.after(() => { model[method] = original; }); };
  let settings = { id: 1, reductions: {}, payCod: true, pages: { homepageOrder: ['hero'] }, freeShippingThreshold: 99999 };
  let savedOrder, promoUses = 0;
  const offer = { ...defaultReductions, enabled: true };
  const product = { id: 'product', slug: 'product', name: 'Produit', status: 'ACTIVE', price: 10000, stock: 100, images: ['/main.webp'], shades: [], brand: { name: 'Brand', slug: 'brand' }, category: { name: 'Care', slug: 'care' }, createdAt: new Date(), updatedAt: new Date() };
  mock(prisma.storeSettings, 'upsert', async ({ update }) => (settings = { ...settings, ...update }));
  mock(prisma.adminUser, 'findUnique', async ({ where }) => ({ id: where.id, isActive: true, role: where.id === 'owner' ? 'OWNER' : where.id === 'admin' ? 'ADMIN' : 'EDITOR' }));
  mock(prisma.product, 'findMany', async () => [product]);
  mock(prisma.product, 'count', async () => 1);
  mock(prisma.product, 'findFirst', async () => product);
  mock(prisma.review, 'findMany', async () => []);
  mock(prisma.homeSection, 'findMany', async () => [{ id: 'section', title: 'Sélection', products: [{ product }] }]);
  mock(prisma.banner, 'findMany', async () => []);
  mock(prisma.shippingRate, 'findUnique', async () => ({ isActive: true, homePrice: 500, stopdeskPrice: 300 }));
  mock(prisma.deliveryCommune, 'count', async () => 0);
  mock(prisma.deliveryCenter, 'count', async () => 0);
  mock(prisma.client, 'findUnique', async () => null);
  mock(prisma.promoCode, 'findUnique', async () => ({ id: 'coupon', code: 'TEST', isActive: true, type: 'PERCENT', value: 10, minOrder: 0, maxUses: null, usedCount: 0 }));
  mock(prisma, '$transaction', async callback => callback({
    client: { create: async ({ data }) => ({ ...data, id: 'guest' }) },
    promoCode: { update: async () => { promoUses++; } },
    order: { findFirst: async () => null, create: async ({ data }) => { savedOrder = data; return { ...data, id: 'order', items: data.items.create, history: [], createdAt: new Date() }; } },
  }));
  const app = express(); app.use(express.json()); app.use('/settings', requireAdmin, settingsRouter); app.use('/shop', shopRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = (id = 'owner') => ({ Authorization: `Bearer ${signToken({ id })}`, 'Content-Type': 'application/json' });
  const save = (body, id = 'owner') => fetch(base + '/settings/reductions', { method: 'PUT', headers: auth(id), body: JSON.stringify(body) });
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const payload = { customerName: 'Test Client', customerPhone: '0550123456', address: 'Adresse de test', commune: 'Alger', wilayaCode: 16, deliveryType: 'STOPDESK', paymentMethod: 'COD', items: [{ productId: 'product', quantity: 1, unitPrice: 1 }], subtotal: 1 };
  try {
    assert.deepEqual(await (await fetch(base + '/settings/reductions', { headers: auth() })).json(), defaultReductions);
    assert.equal((await fetch(base + '/settings/reductions')).status, 401);
    assert.equal((await save(offer, 'editor')).status, 403);
    assert.equal((await fetch(base + '/settings/reductions', { headers: auth('editor') })).status, 403);
    for (const invalid of [{ ...offer, percentage: 101 }, { ...offer, percentage: 0 }, { ...offer, percentage: 2.5 }, { ...offer, homeThreshold: -1 }, { ...offer, payCod: false }]) assert.equal((await save(invalid)).status, 400);
    assert.equal((await save(offer)).status, 200);
    assert.equal(settings.payCod, true); assert.deepEqual(settings.pages, { homepageOrder: ['hero'] });
    const publicSettings = await (await fetch(base + '/shop/settings')).json();
    assert.deepEqual(publicSettings.reductions, offer);
    const card = (await (await fetch(base + '/shop/products?ids=product')).json()).products[0];
    assert.equal(card.price, 9000); assert.equal(card.compareAtPrice, 10000); assert.equal(product.price, 10000);
    assert.equal((await (await fetch(base + '/shop/products/product')).json()).price, 9000);
    assert.equal((await (await fetch(base + '/shop/home')).json()).sections[0].products[0].price, 9000);
    for (const [type, threshold, fee] of [['STOPDESK', 9000, 300], ['HOME', 13500, 500]]) {
      for (const [subtotal, expected] of [[threshold - 1, fee], [threshold, 0], [threshold + 1, 0]]) {
        const response = await post('/shop/delivery/quote', { wilayaCode: 16, deliveryType: type, subtotal });
        assert.equal(response.status, 200); assert.equal((await response.json()).fee, expected);
      }
    }
    assert.equal((await post('/shop/orders', payload)).status, 201);
    assert.equal(savedOrder.subtotal, 9000); assert.equal(savedOrder.total, 9000); assert.equal(savedOrder.items.create[0].unitPrice, 9000);
    assert.equal((await post('/shop/orders', { ...payload, deliveryType: 'HOME' })).status, 201);
    assert.equal(savedOrder.shippingFee, 500); assert.equal(savedOrder.total, 9500);
    assert.equal((await post('/shop/promo/validate', { code: 'TEST', subtotal: 9000 })).status, 400);
    assert.equal((await post('/shop/orders', { ...payload, promoCode: 'TEST' })).status, 400);
    assert.equal(promoUses, 0);
    assert.equal((await save({ ...offer, allowPromoCodes: true }, 'admin')).status, 200);
    assert.equal((await post('/shop/orders', { ...payload, promoCode: 'TEST' })).status, 201);
    assert.equal(savedOrder.discount, 900); assert.equal(savedOrder.shippingFee, 0); assert.equal(savedOrder.total, 8100); assert.equal(promoUses, 1);
    await save({ ...offer, enabled: false, stopdeskThreshold: 0, homeThreshold: 0 });
    assert.equal((await post('/shop/orders', payload)).status, 201);
    assert.equal(savedOrder.total, 10300);
    assert.equal((await (await post('/shop/delivery/quote', { wilayaCode: 16, deliveryType: 'HOME', subtotal: 999999 })).json()).fee, 500);
    assert.equal((await (await fetch(base + '/shop/products/product')).json()).price, 10000);
    // An old settings form cannot overwrite the new independent promotion.
    await fetch(base + '/settings', { method: 'PUT', headers: auth(), body: JSON.stringify({ storeName: 'Eclora', contactEmail: 'test@example.com', contactPhone: '', address: '', announcementText: '', announcementEnabled: true, freeShippingThreshold: 0, payments: { COD: true, BARIDIMOB: false, CIB: false }, socials: { instagram: '', facebook: '', tiktok: '' }, maintenanceMode: false }) });
    assert.equal(settings.reductions.homeThreshold, 0);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('unit rounding and catalogue filter bounds agree for discounted prices', () => {
  for (const percentage of [1, 10, 33, 99, 100]) {
    const offer = { ...defaultReductions, enabled: true, percentage };
    const bounds = basePriceBounds(2, 7, offer);
    for (let price = 0; price < 1000; price++) {
      const effective = effectivePrice(price, offer);
      assert.equal((bounds.gte === undefined || price >= bounds.gte) && (bounds.lte === undefined || price <= bounds.lte), effective >= 2 && effective <= 7);
    }
  }
  assert.equal(effectivePrice(999, { ...defaultReductions, enabled: true }), 899);
  assert.equal(effectivePrice(999, defaultReductions), 999);
});
