// Store settings and the admin team.
import { reductions, reductionsSchema } from '../lib/reductions.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, forbidden, handler } from '../lib/http.js';
import * as s from '../lib/serialize.js';
import { MANAGERS, requireRole } from '../middleware/auth.js';
import { messagingSettingsSchema, pageSettingsSchema } from '../lib/page-content.js';
import { contactInboxRouter } from './contact.js';
import { launchDeadline } from '../lib/storefront-launch.js';

// ─── Settings ───────────────────────────────────────────────────────────────

export const settingsRouter = Router();
settingsRouter.use('/messages', requireRole(...MANAGERS), contactInboxRouter);

const settingsSchema = z.object({
  storeName: z.string().min(1),
  contactEmail: z.string().email('Email invalide'),
  contactPhone: z.string(),
  address: z.string(),
  announcementText: z.string().max(120),
  announcementTexts: z.array(z.string().trim().max(120)).max(3).optional(),
  announcementInterval: z.number().int().min(1).max(60).optional(),
  announcementEnabled: z.boolean(),
  freeShippingThreshold: z.number().int().min(0),
  payments: z.object({ COD: z.boolean(), BARIDIMOB: z.boolean(), CIB: z.boolean() }),
  socials: z.object({ instagram: z.string(), facebook: z.string(), tiktok: z.string() }),
  maintenanceMode: z.boolean(),
  yalidine: z
    .object({
      fromWilaya: z.number().int().min(1).max(99),
      autoSync: z.boolean(),
      parcel: z.object({
        length: z.number().int().min(0).max(300),
        width: z.number().int().min(0).max(300),
        height: z.number().int().min(0).max(300),
        weight: z.number().int().min(0).max(100),
      }),
    })
    .partial()
    .optional(),
});

/** There is exactly one settings row, id = 1. */
export async function getSettings() {
  return prisma.storeSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

settingsRouter.get(
  '/',
  handler(async (_req, res) => {
    res.json(s.settings(await getSettings()));
  })
);

settingsRouter.get('/reductions', requireRole(...MANAGERS), handler(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(reductions((await getSettings()).reductions));
}));

settingsRouter.put('/reductions', requireRole(...MANAGERS), handler(async (req, res) => {
  const input = reductionsSchema.parse(req.body);
  const updated = await prisma.storeSettings.upsert({
    where: { id: 1 }, create: { id: 1, reductions: input }, update: { reductions: input },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json(reductions(updated.reductions));
}));

settingsRouter.get('/launch', requireRole(...MANAGERS), handler(async (_req, res) => {
  const settings = await getSettings();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ enabled: settings.countdownEnabled, opensAt: new Date(launchDeadline()).toISOString() });
}));

// Save only this switch, so older shop/page forms cannot overwrite it.
settingsRouter.put('/launch', requireRole(...MANAGERS), handler(async (req, res) => {
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  const settings = await prisma.storeSettings.upsert({
    where: { id: 1 }, create: { id: 1, countdownEnabled: enabled }, update: { countdownEnabled: enabled },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ enabled: settings.countdownEnabled, opensAt: new Date(launchDeadline()).toISOString() });
}));

type PublicPages = { contact?: Record<string, unknown>; [key: string]: unknown };
const messagingKeys = ['chatEnabled', 'whatsappNumber', 'chatPhoneNumber', 'viberNumber'] as const;
function messagingValues(pages: PublicPages | null, phone = '') {
  const contact = pages?.contact;
  let legacyViber = '';
  try { legacyViber = new URL(String(contact?.viberUrl ?? '')).searchParams.get('number') ?? ''; } catch { /* no legacy number */ }
  return {
    chatEnabled: contact?.chatEnabled !== false,
    whatsappNumber: String(contact?.whatsappNumber ?? ''),
    chatPhoneNumber: String(contact?.chatPhoneNumber ?? phone),
    viberNumber: String(contact?.viberNumber ?? legacyViber),
  };
}

settingsRouter.get('/messaging', requireRole(...MANAGERS), handler(async (_req, res) => {
  const settings = await getSettings();
  res.json(messagingValues(settings.pages as PublicPages | null, settings.contactPhone));
}));

// Change channel numbers without touching page copy, orders or store settings.
settingsRouter.put('/messaging', requireRole(...MANAGERS), handler(async (req, res) => {
  const input = messagingSettingsSchema.parse(req.body);
  const previous = await prisma.storeSettings.findUnique({ where: { id: 1 }, select: { pages: true } });
  const previousPages = previous?.pages as PublicPages | null;
  const pages = { ...previousPages, contact: { ...previousPages?.contact, ...input } } as import('@prisma/client').Prisma.InputJsonObject;
  const updated = await prisma.storeSettings.upsert({ where: { id: 1 }, create: { id: 1, pages }, update: { pages } });
  res.json(messagingValues(updated.pages as PublicPages | null));
}));

// Save public page content separately so payment, delivery and team settings
// cannot be overwritten by an older page editor tab.
settingsRouter.put('/pages', requireRole(...MANAGERS), handler(async (req, res) => {
  const input = pageSettingsSchema.parse(req.body);
  const previous = await prisma.storeSettings.findUnique({ where: { id: 1 }, select: { pages: true } });
  const previousPages = previous?.pages as { contact?: Record<string, string | boolean> } | undefined;
  const pageContact = { ...input.pages.contact };
  // An older page-editor tab must not replace numbers saved from Messages.
  for (const key of messagingKeys) delete pageContact[key];
  const data = { ...input, pages: { ...previousPages, ...input.pages, contact: { ...previousPages?.contact, ...pageContact } } };
  const updated = await prisma.storeSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  res.json(s.settings(updated));
}));

settingsRouter.put(
  '/',
  requireRole(...MANAGERS),
  handler(async (req, res) => {
    const input = settingsSchema.parse(req.body);
    if (!Object.values(input.payments).some(Boolean)) throw badRequest('Activez au moins un moyen de paiement');
    const messages = input.announcementTexts?.filter(Boolean);
    const announcementText = messages ? messages[0] ?? '' : input.announcementText;
    const rotation = {
      ...(messages !== undefined ? { announcementTexts: messages } : {}),
      ...(input.announcementInterval !== undefined ? { announcementInterval: input.announcementInterval } : {}),
    };

    const updated = await prisma.storeSettings.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        ...input,
        ...rotation,
        announcementText,
        payCod: input.payments.COD,
        payBaridimob: input.payments.BARIDIMOB,
        payCib: input.payments.CIB,
        ...input.socials,
        payments: undefined,
        socials: undefined,
        yalidine: undefined,
      } as never,
      update: {
        storeName: input.storeName,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address,
        announcementText,
        ...rotation,
        announcementEnabled: input.announcementEnabled,
        freeShippingThreshold: input.freeShippingThreshold,
        payCod: input.payments.COD,
        payBaridimob: input.payments.BARIDIMOB,
        payCib: input.payments.CIB,
        instagram: input.socials.instagram,
        facebook: input.socials.facebook,
        tiktok: input.socials.tiktok,
        maintenanceMode: input.maintenanceMode,
        ...(input.yalidine?.fromWilaya ? { yalidineFromWilaya: input.yalidine.fromWilaya } : {}),
        ...(input.yalidine?.autoSync !== undefined ? { yalidineAutoSync: input.yalidine.autoSync } : {}),
        ...(input.yalidine?.parcel
          ? {
              parcelLength: input.yalidine.parcel.length,
              parcelWidth: input.yalidine.parcel.width,
              parcelHeight: input.yalidine.parcel.height,
              parcelWeight: input.yalidine.parcel.weight,
            }
          : {}),
      },
    });
    res.json(s.settings(updated));
  })
);

// ─── Team ───────────────────────────────────────────────────────────────────

export const teamRouter = Router();

const userSchema = z.object({
  name: z.string().min(1, 'Le nom est obligatoire'),
  email: z.string().email('Email invalide'),
  role: z.enum(['OWNER', 'ADMIN', 'EDITOR', 'SUPPORT']),
  isActive: z.boolean().default(true),
  password: z.string().min(8, 'Mot de passe : 8 caractères minimum').optional(),
});

teamRouter.get(
  '/',
  handler(async (_req, res) => {
    const users = await prisma.adminUser.findMany({ orderBy: { createdAt: 'asc' } });
    res.json(users.map(s.adminUser));
  })
);

teamRouter.post(
  '/',
  requireRole(...MANAGERS),
  handler(async (req, res) => {
    const input = userSchema.parse(req.body);
    if (!input.password) throw badRequest('Mot de passe obligatoire');
    if (input.role === 'OWNER') throw badRequest('Il ne peut y avoir qu’un seul propriétaire');

    const created = await prisma.adminUser.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        role: input.role,
        isActive: input.isActive,
        passwordHash: await bcrypt.hash(input.password, 10),
      },
    });
    res.status(201).json(s.adminUser(created));
  })
);

teamRouter.put(
  '/:id',
  requireRole(...MANAGERS),
  handler(async (req, res) => {
    const input = userSchema.parse(req.body);
    const target = await prisma.adminUser.findUniqueOrThrow({ where: { id: req.params.id } });

    if (target.role === 'OWNER' && (input.role !== 'OWNER' || !input.isActive)) {
      throw badRequest('Le propriétaire ne peut pas être rétrogradé ou désactivé');
    }
    if (target.role !== 'OWNER' && input.role === 'OWNER') {
      throw badRequest('Il ne peut y avoir qu’un seul propriétaire');
    }

    const updated = await prisma.adminUser.update({
      where: { id: target.id },
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        role: input.role,
        isActive: input.isActive,
        ...(input.password ? { passwordHash: await bcrypt.hash(input.password, 10) } : {}),
      },
    });
    res.json(s.adminUser(updated));
  })
);

teamRouter.delete(
  '/:id',
  requireRole(...MANAGERS),
  handler(async (req, res) => {
    const target = await prisma.adminUser.findUniqueOrThrow({ where: { id: req.params.id } });
    if (target.role === 'OWNER') throw badRequest('Le propriétaire ne peut pas être supprimé');
    if (target.id === req.admin?.id) throw forbidden('Vous ne pouvez pas supprimer votre propre compte');

    await prisma.adminUser.delete({ where: { id: target.id } });
    res.status(204).end();
  })
);
