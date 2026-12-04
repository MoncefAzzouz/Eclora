import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../src/lib/admin/api';

test('reference requests deduplicate per admin session, invalidate on edits, retry failures, and leave products fresh', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map([['eclora-admin-token', 'owner-session']]);
  const storage: Storage = { get length() { return values.size; }, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); }, clear: () => values.clear(), key: (index) => [...values.keys()][index] ?? null };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const calls: { url: string; method: string }[] = []; let fail = false; let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    calls.push({ url: String(input), method: options?.method ?? 'GET' });
    return fail ? Response.json({ error: 'Temporary error' }, { status: 503 }) : Response.json([]);
  });
  try {
    await Promise.all([api.categories.list(), api.categories.list()]); assert.equal(calls.length, 1);
    await api.categories.list(); assert.equal(calls.length, 1);
    await api.products.get('p1'); await api.products.get('p1'); assert.equal(calls.filter((x) => x.url.endsWith('/products/p1')).length, 2);
    await api.categories.remove('c1'); await api.categories.list(); assert.equal(calls.filter((x) => x.url.endsWith('/categories') && x.method === 'GET').length, 2);
    now += 60_001; await api.categories.list(); assert.equal(calls.filter((x) => x.url.endsWith('/categories') && x.method === 'GET').length, 3);
    storage.setItem('eclora-admin-token', 'other-session'); await api.categories.list(); assert.equal(calls.filter((x) => x.url.endsWith('/categories') && x.method === 'GET').length, 4);
    fail = true; await assert.rejects(api.brands.list()); fail = false; await api.brands.list(); assert.equal(calls.filter((x) => x.url.endsWith('/brands')).length, 2);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
