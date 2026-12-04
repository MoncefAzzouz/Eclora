import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { sanitizeSvg, SVG_CSP } from '../lib/svg.js';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Router } from 'express';
import multer from 'multer';
import { badRequest, handler } from '../lib/http.js';
import { r2Storage, uploadObjectKey } from '../lib/r2.js';
import { imageCache } from '../lib/image-cache.js';

/** Local fallback for development and files uploaded before R2 was enabled. */
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
mkdirSync(UPLOAD_DIR, { recursive: true });
const originals = imageCache(path.resolve(process.cwd(), '.cache/r2-originals'));

// SVG uploads are sanitized before storage and served with a restrictive CSP.
const ALLOWED = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
  ['image/gif', '.gif'],
  ['image/svg+xml', '.svg'],
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      return cb(badRequest('Format non supporté. Utilisez JPG, PNG, WEBP, AVIF, GIF ou SVG.'));
    }
    cb(null, true);
  },
});

export const uploadsRouter = Router();

// R2 stays private: the backend authenticates reads and serves only image keys
// in the uploads/ namespace. Keeping the URL same-origin also supports next/image.
export const uploadImagesRouter = Router();
uploadImagesRouter.get('/:filename', handler(async (req, res, next) => {
  const filename = req.params.filename;
  if (!r2Storage || !filename || !/^[a-zA-Z0-9_-]{1,200}\.(jpg|jpeg|png|webp|avif|gif|svg)$/.test(filename)) {
    next();
    return;
  }

  try {
    const input = { Bucket: r2Storage.bucket, Key: uploadObjectKey(filename) };
    if (req.method !== 'HEAD') {
      try {
        const image = await originals.get(filename, async () => {
          const object = await r2Storage!.client.send(new GetObjectCommand(input));
          if (!object.Body) throw new Error('R2 returned no image stream');
          return { body: Buffer.from(await object.Body.transformToByteArray()), etag: object.ETag, lastModified: object.LastModified?.toISOString() };
        });
        const extension = path.extname(filename).toLowerCase();
        res.setHeader('Content-Type', [...ALLOWED].find(([, ext]) => ext === extension)?.[0] ?? 'image/jpeg');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (extension === '.svg') res.setHeader('Content-Security-Policy', SVG_CSP);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        if (image.etag) res.setHeader('ETag', image.etag);
        if (image.lastModified) res.setHeader('Last-Modified', new Date(image.lastModified).toUTCString());
        if (req.fresh) { res.status(304).end(); return; }
        res.setHeader('Content-Length', image.body.length);
        res.end(image.body);
        return;
      } catch (error) {
        // Disk-full/read-only cache must never prevent an R2 image read.
        if (!['ENOSPC', 'EACCES', 'EROFS', 'EDQUOT', 'EIO'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      }
    }
    const object = req.method === 'HEAD'
      ? await r2Storage.client.send(new HeadObjectCommand(input))
      : await r2Storage.client.send(new GetObjectCommand(input));

    const extension = path.extname(filename).toLowerCase();
    const contentType = [...ALLOWED].find(([, ext]) => ext === extension)?.[0] ?? 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    if (extension === '.svg') res.setHeader('Content-Security-Policy', SVG_CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    if (object.ETag) res.setHeader('ETag', object.ETag);
    if (object.LastModified) res.setHeader('Last-Modified', object.LastModified.toUTCString());

    if (req.fresh) {
      if ('Body' in object && object.Body instanceof Readable) object.Body.destroy();
      res.status(304).end();
      return;
    }
    if (object.ContentLength !== undefined) res.setHeader('Content-Length', object.ContentLength);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    if (!('Body' in object) || !(object.Body instanceof Readable)) throw new Error('R2 returned no image stream');
    await pipeline(object.Body, res);
  } catch (error) {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
      next();
      return;
    }
    throw error;
  }
}));

uploadsRouter.post(
  '/',
  upload.single('file'),
  handler(async (req, res) => {
    if (!req.file) throw badRequest('Aucun fichier reçu.');
    const filename = `${Date.now()}-${randomUUID()}${ALLOWED.get(req.file.mimetype)}`;
    const body = req.file.mimetype === 'image/svg+xml' ? sanitizeSvg(req.file.buffer) : req.file.buffer;
    if (r2Storage) {
      await r2Storage.client.send(new PutObjectCommand({
        Bucket: r2Storage.bucket,
        Key: uploadObjectKey(filename),
        Body: body,
        ContentType: req.file.mimetype,
        CacheControl: 'public, max-age=31536000, immutable',
      }));
    } else {
      await writeFile(path.join(UPLOAD_DIR, filename), body);
    }
    req.file.filename = filename;
    req.file.size = body.length;
    // Relative on purpose: the storefront proxies /uploads to this API, so the
    // image stays same-origin and next/image can optimise it.
    const url = `/uploads/${req.file.filename}`;
    res.status(201).json({ url, filename: req.file.filename, size: req.file.size });
  }),
);
