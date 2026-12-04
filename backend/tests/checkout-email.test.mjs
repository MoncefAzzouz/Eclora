import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { shopRouter } from '../dist/routes/storefront.js';
import { errorHandler } from '../dist/middleware/error.js';
import { signCustomerToken } from '../dist/middleware/customer.js';

test('guest and account checkout allow no email, but still validate an entered address and required contact details', async (t) => {
  let savedOrder, savedClient, existing = null;
  const mock = (model, method, implementation) => {
    const original = prisma[model][method];
    prisma[model][method] = implementation;
    t.after(() => { prisma[model][method] = original; });
  };
  mock('storeSettings', 'upsert', async () => ({ payCod: true, freeShippingThreshold: 0 }));
  mock('product', 'findMany', async () => [{ id: 'product', name: 'Produit', price: 1200, stock: 10, images: [], shades: [], brand: { name: 'Eclora' } }]);
  mock('shippingRate', 'findUnique', async () => ({ isActive: true, homePrice: 500, stopdeskPrice: 300, deliveryDays: '2 jours' }));
  mock('deliveryCommune', 'count', async () => 0);
  mock('client', 'findUnique', async () => existing);
  const tx = {
    client: {
      create: async ({ data }) => { savedClient = data; return { id: 'guest', ...data }; },
      update: async ({ data }) => { savedClient = data; return { ...existing, ...data }; },
    },
    order: {
      findFirst: async () => null,
      create: async ({ data }) => {
        savedOrder = data;
        return { ...data, id: 'test-order', items: data.items.create, history: [], createdAt: new Date() };
      },
    },
  };
  const transaction = prisma.$transaction;
  prisma.$transaction = async (callback) => callback(tx);
  t.after(() => { prisma.$transaction = transaction; });
  const app = express(); app.use(express.json()); app.use('/shop', shopRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const payload = { customerName: 'Client Test', customerPhone: '0550123456', wilayaCode: 16, commune: 'Alger', address: 'Adresse de test', deliveryType: 'HOME', paymentMethod: 'COD', items: [{ productId: 'product', quantity: 1 }] };
  const send = (fields, token) => fetch(base + '/shop/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ ...payload, ...fields }) });
  try {
    for (const fields of [{}, { customerEmail: '' }, { customerEmail: '  \t ' }, { customerEmail: null }]) {
      const response = await send(fields);
      assert.equal(response.status, 201, await response.text());
      assert.equal(savedOrder.customerEmail, null);
      assert.equal(savedClient.email, null);
      assert.equal(savedOrder.total, 1700);
    }
    assert.equal((await send({ customerEmail: '  client@example.com  ' })).status, 201);
    assert.equal(savedOrder.customerEmail, 'client@example.com');
    existing = { id: 'account', isGuest: false, status: 'ACTIVE', email: 'saved@example.com' };
    assert.equal((await send({}, signCustomerToken(existing))).status, 201);
    assert.equal(savedOrder.customerEmail, null);
    assert.equal(savedOrder.clientId, 'account');
    assert.equal(savedClient.email, 'saved@example.com', 'omitting email must not erase the account email');
    for (const fields of [{ customerEmail: 'invalid' }, { customerEmail: 123 }, { customerPhone: '' }, { customerName: '' }, { address: '' }]) {
      savedOrder = undefined;
      const response = await send(fields);
      assert.equal(response.status, 400);
      assert.equal(savedOrder, undefined, 'invalid checkout must not create an order');
    }
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
