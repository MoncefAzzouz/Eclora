import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { imageCache } from '../dist/lib/image-cache.js';

test('R2 originals coalesce concurrent reads and survive a process restart with headers intact', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'eclora-image-cache-'));
  try {
    let calls = 0;
    const image = { body: Buffer.from('image bytes'), etag: '"etag"', lastModified: '2026-12-04T10:00:00.000Z' };
    const load = async () => { calls++; return image; };
    const cache = imageCache(directory);
    assert.deepEqual(await Promise.all([cache.get('photo.png', load), cache.get('photo.png', load)]), [image, image]);
    assert.equal(calls, 1);
    assert.deepEqual(await imageCache(directory).get('photo.png', load), image); assert.equal(calls, 1);
    await writeFile(path.join(directory, 'photo.png'), 'broken');
    assert.deepEqual(await cache.get('photo.png', load), image); assert.equal(calls, 2);
    await assert.rejects(cache.get('../photo.png', load), /Invalid image cache key/); assert.equal(calls, 2);
    assert.deepEqual((await readdir(directory)).sort(), ['photo.png', 'photo.png.json']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('the cache evicts old originals within its disk budget and retries failed downloads', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'eclora-image-cache-'));
  try {
    const cache = imageCache(directory, 2000);
    const load = async () => ({ body: Buffer.alloc(1000) });
    await cache.get('old.webp', load);
    await utimes(path.join(directory, 'old.webp'), new Date(0), new Date(0));
    await cache.get('recent.webp', load); await cache.get('new.webp', load);
    assert.equal((await readdir(directory)).includes('old.webp'), false);
    assert.equal((await readFile(path.join(directory, 'new.webp'))).length, 1000);
    await assert.rejects(cache.get('retry.webp', async () => { throw new Error('R2 unavailable'); }), /R2 unavailable/);
    assert.equal((await cache.get('retry.webp', load)).body.length, 1000);
    assert.equal((await readdir(directory)).filter((file) => !file.endsWith('.json')).length, 2);
    await cache.get('large.webp', async () => ({ body: Buffer.alloc(2500) }));
    assert.equal((await readdir(directory)).includes('large.webp'), false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('the upload route serves cached bytes, preserves conditional GET and HEAD, and rejects missing or invalid keys', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'eclora-image-route-'));
  const previousDirectory = process.cwd();
  const names = ['R2_BUCKET', 'R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.chdir(directory);
  Object.assign(process.env, { R2_BUCKET: 'fixture', R2_ENDPOINT: 'https://r2.example.com', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture' });
  let server;
  try {
    const { default: express } = await import('express');
    const { uploadImagesRouter } = await import('../dist/routes/uploads.js');
    const { r2Storage } = await import('../dist/lib/r2.js');
    let gets = 0, heads = 0;
    const bytes = Buffer.from('fixture image');
    r2Storage.client.send = async (command) => {
      if (command.input.Key.endsWith('missing.png')) throw { $metadata: { httpStatusCode: 404 } };
      if (command.constructor.name === 'HeadObjectCommand') heads++; else gets++;
      return { ETag: '"fixture-etag"', LastModified: new Date('2026-12-04T10:00:00Z'), ContentLength: bytes.length, Body: { transformToByteArray: async () => bytes } };
    };
    const app = express(); app.use('/uploads', uploadImagesRouter);
    server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/uploads/`;
    for (let i = 0; i < 2; i++) {
      const response = await fetch(base + 'fixture.png'); assert.equal(response.status, 200);
      assert.equal(await response.text(), bytes.toString()); assert.equal(response.headers.get('content-type'), 'image/png');
      assert.equal(response.headers.get('etag'), '"fixture-etag"'); assert.match(response.headers.get('cache-control'), /immutable/);
    }
    // fetch adds Cache-Control: no-cache to conditional requests; use HTTP to
    // exercise a browser's normal conditional read without that override.
    const { get } = await import('node:http');
    const conditional = await new Promise((resolve, reject) => {
      get(base + 'fixture.png', { headers: { 'If-None-Match': '"fixture-etag"' } }, (response) => {
        let body = ''; response.on('data', (chunk) => { body += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, body }));
      }).on('error', reject);
    });
    assert.equal(conditional.status, 304); assert.equal(conditional.body, ''); assert.equal(gets, 1);
    const head = await fetch(base + 'fixture.png', { method: 'HEAD' });
    assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), String(bytes.length)); assert.equal(await head.text(), ''); assert.equal(heads, 1);
    assert.equal((await fetch(base + 'missing.png')).status, 404);
    assert.equal((await fetch(base + 'invalid.svg')).status, 404); assert.equal(gets, 1);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    process.chdir(previousDirectory);
    for (const name of names) if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name];
    await rm(directory, { recursive: true, force: true });
  }
});
