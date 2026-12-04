import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { proxy, config } from '../src/proxy';
import { launchDeadline } from '../src/lib/storefront-launch';

test('all public pages follow the saved switch, without blocking admin or required assets', async (t) => {
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  delete process.env.STOREFRONT_LAUNCH_AT;
  const cutoff = launchDeadline();
  assert.equal(cutoff, Date.parse('2026-12-05T09:00:00Z'));
  let now = cutoff - 1;
  t.mock.method(Date, 'now', () => now);
  let open = false;
  let unavailable = false;
  t.mock.method(globalThis, 'fetch', async (_url: string | URL | Request, options?: RequestInit) => {
    if (unavailable) throw new Error('API unavailable');
    const cookie = new Headers(options?.headers).get('cookie');
    return Response.json({ serverNow: now, opensAt: new Date(cutoff).toISOString(), open: open || cookie === 'eclora-storefront-preview=verified-owner-fixture' });
  });
  try {
    for (const path of ['/product/example', '/shop/skin-care', '/contact', '/compte', '/commande', '/admin-other', '/a-propos?preview=1']) {
      assert.equal(doesProxyMatch({ config, url: path }), true);
      const response = await proxy(new NextRequest(`https://ecloraalgerie.com${path}`));
      assert.equal(response.headers.get('x-middleware-rewrite'), 'https://ecloraalgerie.com/');
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    }
    for (const path of ['/admin', '/admin/login', '/admin/products/new', '/test']) {
      const response = await proxy(new NextRequest(`https://ecloraalgerie.com${path}`));
      assert.equal(response.headers.get('x-middleware-next'), '1');
    }
    for (const path of ['/api/admin/products', '/api/shop/products', '/api/launch', '/_next/static/test.js', '/_next/image?url=test', '/images/Eclora%20Horizontal.svg', '/uploads/product.png', '/icon.svg']) {
      assert.equal(doesProxyMatch({ config, url: path }), false);
    }
    open = true;
    const manual = await proxy(new NextRequest('https://ecloraalgerie.com/product/example'));
    assert.equal(manual.headers.get('x-middleware-next'), '1');
    assert.equal(manual.headers.get('x-middleware-rewrite'), null);
    open = false;
    const preview = await proxy(new NextRequest('https://ecloraalgerie.com/product/example', { headers: { Cookie: 'eclora-storefront-preview=verified-owner-fixture' } }));
    assert.equal(preview.headers.get('x-middleware-next'), '1');
    const forged = await proxy(new NextRequest('https://ecloraalgerie.com/product/example', { headers: { Cookie: 'eclora-storefront-preview=true' } }));
    assert.equal(forged.headers.get('x-middleware-rewrite'), 'https://ecloraalgerie.com/');
    const closedAgain = await proxy(new NextRequest('https://ecloraalgerie.com/product/example'));
    assert.equal(closedAgain.headers.get('x-middleware-rewrite'), 'https://ecloraalgerie.com/');
    unavailable = true;
    const offline = await proxy(new NextRequest('https://ecloraalgerie.com/product/example'));
    assert.equal(offline.headers.get('x-middleware-rewrite'), 'https://ecloraalgerie.com/');
    assert.equal((await proxy(new NextRequest('https://ecloraalgerie.com/admin/settings'))).headers.get('x-middleware-next'), '1');
    now = cutoff;
    const opened = await proxy(new NextRequest('https://ecloraalgerie.com/product/example'));
    assert.equal(opened.headers.get('x-middleware-next'), '1');
    assert.equal(opened.headers.get('x-middleware-rewrite'), null);
  } finally {
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT;
    else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});
