import { z } from 'zod';

export const reductionsSchema = z.object({
  enabled: z.boolean(),
  percentage: z.number().int().min(1).max(100),
  allowPromoCodes: z.boolean(),
  stopdeskThreshold: z.number().int().min(0).max(100000000),
  homeThreshold: z.number().int().min(0).max(100000000),
}).strict();

export type Reductions = z.infer<typeof reductionsSchema>;
export const defaultReductions: Reductions = {
  enabled: false, percentage: 10, allowPromoCodes: false,
  stopdeskThreshold: 9000, homeThreshold: 13500,
};

export function reductions(value: unknown): Reductions {
  const parsed = reductionsSchema.safeParse(value);
  return parsed.success ? parsed.data : { ...defaultReductions };
}

/** Round each discounted unit once, identically in the catalogue and orders. */
export function effectivePrice(price: number, offer: Reductions): number {
  return offer.enabled ? Math.round(price * (100 - offer.percentage) / 100) : price;
}

export function priceFields(product: { price: number; compareAtPrice?: number | null }, offer: Reductions) {
  const price = effectivePrice(product.price, offer);
  return { price, compareAtPrice: price < product.price ? product.price : product.compareAtPrice };
}

export function shippingThreshold(value: unknown, type: 'HOME' | 'STOPDESK'): number {
  const offer = reductions(value);
  return type === 'HOME' ? offer.homeThreshold : offer.stopdeskThreshold;
}

export function promoAllowed(value: unknown): boolean {
  const offer = reductions(value);
  return !offer.enabled || offer.allowPromoCodes;
}

/** Translate filters on displayed prices into bounds on stored base prices. */
export function basePriceBounds(min: number | undefined, max: number | undefined, offer: Reductions) {
  const factor = offer.enabled ? (100 - offer.percentage) / 100 : 1;
  if (!factor) return min && min > 0 ? { gte: 1, lte: 0 } : {};
  return {
    ...(min !== undefined ? { gte: Math.max(0, Math.ceil((min - 0.5) / factor)) } : {}),
    ...(max !== undefined ? { lte: Math.ceil((max + 0.5) / factor) - 1 } : {}),
  };
}
