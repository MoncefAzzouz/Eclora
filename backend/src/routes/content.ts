// Storefront content managed from the admin: banners and home page carousels.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, handler } from '../lib/http.js';
import * as s from '../lib/serialize.js';
import { homeLayout } from '../lib/home-layout.js';
import { getSettings } from './settings.js';
import { CATALOG, requireRole } from '../middleware/auth.js';

// ─── Banners ────────────────────────────────────────────────────────────────

export const bannersRouter = Router();

const bannerSchema = z.object({
  placement: z.enum(['HERO', 'PROMO_DUAL', 'PROMO_MIDDLE']),
  title: z.string().min(1, 'Le titre est obligatoire'),
  subtitle: z.string().nullish(),
  description: z.string().nullish(),
  badge: z.string().nullish(),
  buttonText: z.string().default('Découvrir'),
  // Either an absolute URL or a relative path from our own /uploads folder.
  imageUrl: z
    .string()
    .refine((v) => /^https?:\/\//.test(v) || v.startsWith('/'), 'URL d’image invalide'),
  mobileImageUrl: z.string().trim()
    .refine((v) => v === '' || /^https?:\/\//.test(v) || v.startsWith('/'), 'URL d’image mobile invalide')
    .nullish(),
  link: z.string().default('/'),
  isActive: z.boolean().default(true),
  startsAt: z.string().datetime().nullish(),
  endsAt: z.string().datetime().nullish(),
});

const toDate = (v?: string | null) => (v ? new Date(v) : null);

bannersRouter.get(
  '/',
  handler(async (_req, res) => {
    const banners = await prisma.banner.findMany({ orderBy: [{ placement: 'asc' }, { position: 'asc' }] });
    res.json(banners.map(s.banner));
  })
);

bannersRouter.post(
  '/',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const input = bannerSchema.parse(req.body);
    if (input.startsAt && input.endsAt && input.endsAt < input.startsAt) {
      throw badRequest('La date de fin doit suivre la date de début');
    }
    const count = await prisma.banner.count({ where: { placement: input.placement } });
    const created = await prisma.banner.create({
      data: {
        ...input,
        mobileImageUrl: input.mobileImageUrl || null,
        subtitle: input.subtitle || null,
        description: input.description || null,
        badge: input.badge || null,
        startsAt: toDate(input.startsAt),
        endsAt: toDate(input.endsAt),
        position: count + 1,
      },
    });
    res.status(201).json(s.banner(created));
  })
);

bannersRouter.put(
  '/:id',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const input = bannerSchema.parse(req.body);
    if (input.startsAt && input.endsAt && input.endsAt < input.startsAt) {
      throw badRequest('La date de fin doit suivre la date de début');
    }
    const updated = await prisma.banner.update({
      where: { id: req.params.id },
      data: {
        ...input,
        // Older admin tabs omit this field; only clear it on an explicit removal.
        mobileImageUrl: input.mobileImageUrl === undefined ? undefined : input.mobileImageUrl || null,
        subtitle: input.subtitle || null,
        description: input.description || null,
        badge: input.badge || null,
        startsAt: toDate(input.startsAt),
        endsAt: toDate(input.endsAt),
      },
    });
    res.json(s.banner(updated));
  })
);

bannersRouter.patch(
  '/:id/toggle',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const banner = await prisma.banner.findUniqueOrThrow({ where: { id: req.params.id } });
    const updated = await prisma.banner.update({
      where: { id: banner.id },
      data: { isActive: !banner.isActive },
    });
    res.json(s.banner(updated));
  })
);

bannersRouter.patch(
  '/:id/move',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const { direction } = z.object({ direction: z.union([z.literal(-1), z.literal(1)]) }).parse(req.body);
    const banner = await prisma.banner.findUniqueOrThrow({ where: { id: req.params.id } });
    const group = await prisma.banner.findMany({ where: { placement: banner.placement }, orderBy: { position: 'asc' } });
    const index = group.findIndex((b) => b.id === banner.id);
    const other = group[index + direction];
    if (!other) return res.status(204).end();

    await prisma.$transaction([
      prisma.banner.update({ where: { id: banner.id }, data: { position: other.position } }),
      prisma.banner.update({ where: { id: other.id }, data: { position: banner.position } }),
    ]);
    res.status(204).end();
  })
);

bannersRouter.delete(
  '/:id',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    await prisma.banner.delete({ where: { id: req.params.id } });
    res.status(204).end();
  })
);

// ─── Home sections ──────────────────────────────────────────────────────────

export const homeSectionsRouter = Router();

const sectionSchema = z.object({
  title: z.string().min(1, 'Le titre est obligatoire'),
  productIds: z.array(z.string()).default([]),
  isVisible: z.boolean().default(true),
});

const includeProducts = { products: { orderBy: { position: 'asc' } } } as const;

homeSectionsRouter.get('/layout', handler(async (_req, res) => {
  const [settings, sections] = await Promise.all([getSettings(), prisma.homeSection.findMany({ orderBy: { position: 'asc' } })]);
  res.json(homeLayout(settings.pages, sections.map(s => s.id)));
}));
homeSectionsRouter.put('/layout', requireRole(...CATALOG), handler(async (req, res) => {
  const order = z.array(z.string()).max(1000).refine(values => new Set(values).size === values.length, 'Ordre invalide').parse(req.body);
  await getSettings();
  const saved = await prisma.$transaction(async tx => {
    const settings = await tx.storeSettings.findUniqueOrThrow({ where: { id: 1 } });
    const sections = await tx.homeSection.findMany({ orderBy: { position: 'asc' } });
    const valid = homeLayout({}, sections.map(s => s.id));
    if (order.some(key => !valid.includes(key))) throw badRequest('La structure a changé. Actualisez la page.');
    const resolved = homeLayout({ homepageOrder: order }, sections.map(s => s.id));
    await tx.storeSettings.update({ where: { id: 1 }, data: { pages: { ...(settings.pages as Record<string, never>), homepageOrder: resolved } } });
    return resolved;
  });
  res.json(saved);
}));

homeSectionsRouter.get(
  '/',
  handler(async (_req, res) => {
    const sections = await prisma.homeSection.findMany({ include: includeProducts, orderBy: { position: 'asc' } });
    res.json(sections.map(s.homeSection));
  })
);

homeSectionsRouter.post(
  '/',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const input = sectionSchema.parse(req.body);
    const count = await prisma.homeSection.count();
    const created = await prisma.homeSection.create({
      data: {
        title: input.title,
        isVisible: input.isVisible,
        position: count + 1,
        products: { create: input.productIds.map((productId, i) => ({ productId, position: i })) },
      },
      include: includeProducts,
    });
    res.status(201).json(s.homeSection(created));
  })
);

homeSectionsRouter.put(
  '/:id',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const input = sectionSchema.parse(req.body);
    const { id } = req.params;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.homeSectionProduct.deleteMany({ where: { sectionId: id } });
      return tx.homeSection.update({
        where: { id },
        data: {
          title: input.title,
          isVisible: input.isVisible,
          products: { create: input.productIds.map((productId, i) => ({ productId, position: i })) },
        },
        include: includeProducts,
      });
    });
    res.json(s.homeSection(updated));
  })
);

homeSectionsRouter.patch(
  '/:id/move',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    const { direction } = z.object({ direction: z.union([z.literal(-1), z.literal(1)]) }).parse(req.body);
    const all = await prisma.homeSection.findMany({ orderBy: { position: 'asc' } });
    const index = all.findIndex((x) => x.id === req.params.id);
    const current = all[index];
    const other = all[index + direction];
    if (!current || !other) return res.status(204).end();

    const settings = await getSettings();
    const layout = homeLayout(settings.pages, all.map(s => s.id));
    const reordered = layout.map(key => key === `section:${current.id}` ? `section:${other.id}` : key === `section:${other.id}` ? `section:${current.id}` : key);
    await prisma.$transaction([
      prisma.storeSettings.update({ where: { id: 1 }, data: { pages: { ...(settings.pages as Record<string, never>), homepageOrder: reordered } } }),
      prisma.homeSection.update({ where: { id: current.id }, data: { position: other.position } }),
      prisma.homeSection.update({ where: { id: other.id }, data: { position: current.position } }),
    ]);
    res.status(204).end();
  })
);

homeSectionsRouter.delete(
  '/:id',
  requireRole(...CATALOG),
  handler(async (req, res) => {
    await prisma.homeSection.delete({ where: { id: req.params.id } });
    res.status(204).end();
  })
);
