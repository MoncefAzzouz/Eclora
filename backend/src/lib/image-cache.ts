import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export interface CachedImage {
  body: Buffer;
  etag?: string;
  lastModified?: string;
}

/** R2 is the source of truth. UUID filenames are immutable, so one original
 * can safely serve all optimizer sizes without repeated authenticated reads.
 * Keep only a bounded disk cache; buffers live for the current request only. */
export function imageCache(directory: string, maxBytes = 512 * 1024 * 1024) {
  const pending = new Map<string, Promise<CachedImage>>();
  let pruning: Promise<void> | undefined;
  const filename = (key: string) => {
    if (!/^[a-zA-Z0-9_-]{1,200}\.(jpg|jpeg|png|webp|avif|gif|svg)$/.test(key)) throw new Error('Invalid image cache key');
    return path.join(directory, key);
  };
  async function read(key: string): Promise<CachedImage | null> {
    const file = filename(key);
    try {
      const [body, encoded] = await Promise.all([readFile(file), readFile(file + '.json', 'utf8')]);
      const metadata = JSON.parse(encoded) as { size: number; etag?: string; lastModified?: string };
      if (metadata.size !== body.length) return null;
      await utimes(file, new Date(), new Date());
      return { body, etag: metadata.etag, lastModified: metadata.lastModified };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return null;
      throw error;
    }
  }
  async function prune() {
    const names = (await readdir(directory)).filter((name) => /\.(jpg|jpeg|png|webp|avif|gif|svg)$/.test(name));
    const entries = await Promise.all(names.map(async (name) => {
      try { const info = await stat(filename(name)); return { name, bytes: info.size, modified: info.mtimeMs }; }
      catch { return null; }
    }));
    const files = entries.filter((entry) => entry !== null).sort((a, b) => a.modified - b.modified);
    let total = files.reduce((sum, file) => sum + file.bytes, 0);
    for (const file of files) {
      if (total <= maxBytes) break;
      if (pending.has(file.name)) continue;
      await Promise.all([rm(filename(file.name), { force: true }), rm(filename(file.name) + '.json', { force: true })]);
      total -= file.bytes;
    }
  }
  return {
    async get(key: string, load: () => Promise<CachedImage>): Promise<CachedImage> {
      const file = filename(key);
      const inFlight = pending.get(key);
      if (inFlight) return inFlight;
      let inserted = false;
      const request = (async () => {
        const hit = await read(key);
        if (hit) return hit;
        const image = await load();
        if (image.body.length > Math.min(maxBytes, 8 * 1024 * 1024)) return image;
        const temporary = file + '.' + randomUUID() + '.tmp';
        await mkdir(directory, { recursive: true });
        try {
          await writeFile(temporary, image.body);
          await rename(temporary, file);
          await writeFile(temporary, JSON.stringify({ size: image.body.length, etag: image.etag, lastModified: image.lastModified }));
          await rename(temporary, file + '.json');
          inserted = true;
        } finally { await rm(temporary, { force: true }); }
        return image;
      })();
      pending.set(key, request);
      try { return await request; }
      finally {
        pending.delete(key);
        // Serialize pruning so concurrent cache fills cannot delete the same
        // entry or calculate a budget from half-finished writes.
        if (inserted) {
          pruning = (pruning ?? Promise.resolve()).then(prune).catch(() => undefined);
          await pruning;
        }
      }
    },
  };
}
