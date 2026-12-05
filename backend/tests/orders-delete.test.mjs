import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { prisma } from '../dist/lib/prisma.js';
import { ordersRouter } from '../dist/routes/orders.js';
import { requireAdmin, signToken } from '../dist/middleware/auth.js';
import { errorHandler } from '../dist/middleware/error.js';

test('only managers can delete explicit selected order IDs; invalid requests cannot become an unfiltered delete', async t => {
  const originalDelete = prisma.order.deleteMany, originalUser = prisma.adminUser.findUnique;
  let calls = [], fail = false;
  prisma.order.deleteMany = async args => {
    calls.push(args);
    if (fail) throw new Error('Simulated database failure');
    return { count: args.where.id.in.filter(id => id !== 'already-removed').length };
  };
  prisma.adminUser.findUnique = async ({ where }) => ({ id: where.id, role: where.id, isActive: true });
  t.after(() => { prisma.order.deleteMany = originalDelete; prisma.adminUser.findUnique = originalUser; });
  const app = express(); app.use(express.json()); app.use('/orders', requireAdmin, ordersRouter); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const url = `http://127.0.0.1:${server.address().port}/orders`;
  const remove = (body, role = 'OWNER') => fetch(url, { method: 'DELETE', headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${signToken({ id: role })}` } : {}) }, body: JSON.stringify(body) });
  assert.equal((await remove({ ids: ['first'] }, null)).status, 401);
  for (const role of ['SUPPORT', 'EDITOR']) assert.equal((await remove({ ids: ['first'] }, role)).status, 403);
  for (const body of [{}, { ids: [] }, { ids: [''] }, { ids: ['   '] }, { ids: [1] }, { ids: ['one'], all: true }, { ids: Array(1001).fill('one') }]) {
    assert.equal((await remove(body)).status, 400);
  }
  assert.equal(calls.length, 0, 'invalid or unauthorized requests never reach deletion');
  let response = await remove({ ids: ['first', 'second', 'first'] });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { deletedCount: 2 });
  assert.deepEqual(calls[0], { where: { id: { in: ['first', 'second'] } } });
  response = await remove({ ids: ['already-removed'] }, 'ADMIN');
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { deletedCount: 0 });
  fail = true;
  const originalError = console.error; console.error = () => {};
  try { assert.equal((await remove({ ids: ['third'] })).status, 500); }
  finally { console.error = originalError; }
  assert.deepEqual(calls.at(-1), { where: { id: { in: ['third'] } } });
});
