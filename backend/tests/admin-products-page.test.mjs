import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { productsRouter } from '../dist/routes/products.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { errorHandler } from '../dist/middleware/error.js';

test('admin product pages are bounded, filter the full catalogue, and omit editor-only data', async () => {
  const original = { count: prisma.product.count, findMany: prisma.product.findMany, user: prisma.adminUser.findUnique };
  const calls = [];
  const row = { id: 'p1', name: 'Sérum', sku: 'REF-1', images: ['/uploads/main.png', '/uploads/detail.png'], brandId: 'b1', categoryId: 'skin', price: 100, compareAtPrice: null, stock: 3, lowStockThreshold: 5, status: 'ACTIVE', _count: { shades: 2 } };
  prisma.adminUser.findUnique = async () => ({ id: 'owner', isActive: true, role: 'OWNER' });
  prisma.product.count = async (options) => options?.where?.OR ? 26 : 278;
  prisma.product.findMany = async (options) => { calls.push(options); return options.select ? [row] : [{ ...row, shades: [], tags: [], createdAt: new Date(), updatedAt: new Date(), description: 'Editor content' }]; };
  const app = express(); app.use('/products', requireAdmin, productsRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/products`;
  const headers = { Authorization: `Bearer ${signToken({ id: 'owner' })}` };
  try {
    assert.equal((await fetch(base + '/page')).status, 401);
    const response = await fetch(base + '/page?page=2&q=sérum&categoryId=skin&brandId=b1&status=ACTIVE&stock=low', { headers });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual({ total: result.total, catalogueTotal: result.catalogueTotal, page: result.page, pages: result.pages, limit: result.limit }, { total: 26, catalogueTotal: 278, page: 2, pages: 2, limit: 25 });
    assert.deepEqual(result.items[0].images, ['/uploads/main.png']); assert.equal(result.items[0].referenceCount, 2);
    for (const key of ['description', 'ingredients', 'usageTips', 'shades', '_count']) assert.equal(key in result.items[0], false);
    const query = calls.at(-1); assert.equal(query.skip, 25); assert.equal(query.take, 25);
    assert.equal(query.where.brandId, 'b1'); assert.equal(query.where.categoryId, 'skin'); assert.equal(query.where.status, 'ACTIVE');
    assert.equal(query.where.OR.some((condition) => condition.sku?.contains === 'sérum'), true);
    assert.equal(query.where.OR.some((condition) => condition.brand?.name?.contains === 'sérum'), true);
    assert.deepEqual(query.where.stock.lte, prisma.product.fields.lowStockThreshold);
    await fetch(base + '/page?stock=out', { headers }); assert.equal(calls.at(-1).where.stock, 0);
    const beyond = await (await fetch(base + '/page?page=99&q=sérum', { headers })).json(); assert.equal(beyond.page, 2);
    for (const query of ['limit=9999', 'page=0', 'page=abc', 'stock=invalid', 'status=invalid']) assert.equal((await fetch(base + '/page?' + query, { headers })).status, 400);
    const legacy = await (await fetch(base, { headers })).json(); assert.equal(Array.isArray(legacy), true); assert.equal(legacy[0].description, 'Editor content');
  } finally {
    Object.assign(prisma.product, { count: original.count, findMany: original.findMany }); prisma.adminUser.findUnique = original.user;
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
  }
});
