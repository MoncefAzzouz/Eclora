import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invalidatePublicResources, publicResource } from '../src/lib/public-resource';

test('public navigation data reuses SSR data, coalesces reads, refreshes after expiry and retries failures', async (t) => {
  let now = 1000, calls = 0, fail = false;
  t.mock.method(Date, 'now', () => now);
  const resource = publicResource(async () => { calls++; if (fail) throw new Error('offline'); return `loaded-${calls}`; });
  resource.seed('server menu');
  assert.equal(resource.peek(), 'server menu');
  assert.equal(await resource.load(), 'server menu'); assert.equal(calls, 0);
  now += 60_001;
  assert.deepEqual(await Promise.all([resource.load(), resource.load()]), ['loaded-1', 'loaded-1']); assert.equal(calls, 1);
  now += 60_001; fail = true;
  await assert.rejects(resource.load(), /offline/);
  fail = false; assert.equal(await resource.load(), 'loaded-3');
  resource.clear(); assert.equal(resource.peek(), undefined); assert.equal(await resource.load(), 'loaded-4');
});

test('a response from before invalidation cannot replace freshly seeded navigation data', async () => {
  let finish!: (value: string) => void;
  const resource = publicResource(() => new Promise<string>((resolve) => { finish = resolve; }));
  const pending = resource.load(); resource.seed('new menu'); finish('old menu'); await pending;
  assert.equal(await resource.load(), 'new menu');
});

test('an admin change invalidates public data across tabs in the same browser', async (t) => {
  const previous = ['window', 'localStorage'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const saved = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) } });
  t.after(() => { for (const [key, descriptor] of previous) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); });
  let calls = 0;
  const firstTab = publicResource(async () => ++calls), secondTab = publicResource(async () => ++calls);
  firstTab.seed(10); secondTab.seed(20);
  invalidatePublicResources();
  assert.equal(firstTab.peek(), undefined); assert.equal(secondTab.peek(), undefined);
  assert.equal(await firstTab.load(), 1); assert.equal(await secondTab.load(), 2);
});
