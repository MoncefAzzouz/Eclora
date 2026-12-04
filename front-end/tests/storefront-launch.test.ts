import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { proxy, config } from '../src/proxy';
import { launchDeadline } from '../src/lib/storefront-launch';

test('all public pages are gated, without blocking admin or required assets', (t) => {
  const previous = process.env.STOREFRONT_LAUNCH_AT;
  delete process.env.STOREFRONT_LAUNCH_AT;
  const cutoff = launchDeadline();
  assert.equal(cutoff, Date.parse('2026-12-05T09:00:00Z'));
  let now = cutoff - 1;
  t.mock.method(Date, 'now', () => now);
  try {
    for (const path of ['/product/example', '/shop/skin-care', '/contact', '/compte', '/commande', '/admin-other', '/a-propos?preview=1']) {
      assert.equal(doesProxyMatch({ config, url: path }), true);
      const response = proxy(new NextRequest(`https://ecloraalgerie.com${path}`));
      assert.equal(response.headers.get('x-middleware-rewrite'), 'https://ecloraalgerie.com/');
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    }
    for (const path of ['/admin', '/admin/login', '/admin/products/new']) {
      const response = proxy(new NextRequest(`https://ecloraalgerie.com${path}`));
      assert.equal(response.headers.get('x-middleware-next'), '1');
    }
    for (const path of ['/api/admin/products', '/api/shop/products', '/api/launch', '/_next/static/test.js', '/_next/image?url=test', '/images/Eclora%20Horizontal.svg', '/uploads/product.png', '/icon.svg']) {
      assert.equal(doesProxyMatch({ config, url: path }), false);
    }
    now = cutoff;
    const opened = proxy(new NextRequest('https://ecloraalgerie.com/product/example'));
    assert.equal(opened.headers.get('x-middleware-next'), '1');
    assert.equal(opened.headers.get('x-middleware-rewrite'), null);
  } finally {
    if (previous === undefined) delete process.env.STOREFRONT_LAUNCH_AT;
    else process.env.STOREFRONT_LAUNCH_AT = previous;
  }
});
