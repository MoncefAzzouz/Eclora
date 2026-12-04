import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { DEFAULT_LAUNCH_AT, launchDeadline, launchStatus, storefrontLaunchGate } from '../dist/lib/storefront-launch.js';
import { prisma } from '../dist/lib/prisma.js';

test('public browsing and checkout stay closed until 10:00 AM in Algeria, then reopen without a restart', async (t) => {
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  delete process.env.STOREFRONT_LAUNCH_AT;
  const cutoff = Date.parse('2026-12-05T09:00:00Z');
  assert.equal(Date.parse(DEFAULT_LAUNCH_AT), cutoff);
  let now = cutoff - 1000;
  t.mock.method(Date, 'now', () => now);
  const originalFind = prisma.storeSettings.findUnique;
  prisma.storeSettings.findUnique = async () => ({ countdownEnabled: true });
  const app = express();
  let writes = 0;
  app.get('/api/launch', launchStatus);
  app.use('/api/shop', storefrontLaunchGate);
  app.get('/api/shop/products', (_req, res) => res.json({ products: [] }));
  app.post('/api/shop/orders', (_req, res) => { writes += 1; res.json({ ok: true }); });
  app.get('/api/admin/fixture', (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const blocked = await fetch(`${base}/api/shop/products`);
    assert.equal(blocked.status, 503);
    assert.equal((await blocked.json()).code, 'storefront_not_open');
    assert.equal(blocked.headers.get('cache-control'), 'no-store');
    assert.equal(blocked.headers.get('retry-after'), 'Sat, 05 Dec 2026 09:00:00 GMT');
    assert.equal((await fetch(`${base}/api/shop/orders`, { method: 'POST' })).status, 503);
    assert.equal(writes, 0);
    assert.equal((await fetch(`${base}/api/admin/fixture`)).status, 200);
    const before = await (await fetch(`${base}/api/launch`)).json();
    assert.equal(before.open, false); assert.equal(before.serverNow, now);
    now = cutoff;
    assert.equal((await fetch(`${base}/api/shop/products`)).status, 200);
    assert.equal((await fetch(`${base}/api/shop/orders`, { method: 'POST' })).status, 200);
    assert.equal(writes, 1);
    const opened = await fetch(`${base}/api/launch`);
    assert.equal((await opened.json()).open, true);
    assert.equal(opened.headers.get('cache-control'), 'no-store');
    now = cutoff + 86400000;
    assert.equal((await fetch(`${base}/api/shop/products`)).status, 200);
  } finally {
    prisma.storeSettings.findUnique = originalFind;
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT;
    else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});

test('an invalid launch override keeps the configured December opening date', () => {
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  try {
    process.env.STOREFRONT_LAUNCH_AT = 'invalid';
    assert.equal(launchDeadline(), Date.parse(DEFAULT_LAUNCH_AT));
  } finally {
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT;
    else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});
