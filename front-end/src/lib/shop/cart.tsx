'use client';

import React, { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { Product } from '@/data/products';
import { shopApi, toProduct, formatDA } from './api';
import { defaultReductions, type Reductions } from '@/lib/reductions';
import { useAsyncData } from '@/lib/useAsyncData';

type Promo = Awaited<ReturnType<typeof shopApi.validatePromo>>;

export interface CartLine {
  product: Product;
  quantity: number;
  shade?: string;
}

interface CartApi {
  promo: Promo | null;
  promoCode: string;
  promoError: string | null;
  promoPending: boolean;
  applyPromo: (code: string) => void;
  removePromo: () => void;
  discount: number;
  total: number;
  reductions?: Reductions;
  pricing: boolean;
  pricingError: string | null;
  refreshPrices: () => void;
  items: CartLine[];
  /** Total number of units, for the header badge. */
  count: number;
  /** Subtotal in dinars. Recomputed server-side at checkout. */
  subtotal: number;
  add: (product: Product, shade?: string, quantity?: number) => void;
  updateQuantity: (productId: string, delta: number, shade?: string) => void;
  remove: (productId: string, shade?: string) => void;
  clear: () => void;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  /** False until the stored cart has been read on the client. */
  ready: boolean;
}

const STORAGE_KEY = 'eclora-cart-v1';
const EMPTY: CartLine[] = [];

// The cart lives in localStorage, which is an external store: reading it with
// useSyncExternalStore keeps server and client renders consistent.
let lines: CartLine[] = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function loadOnce(): CartLine[] {
  if (loaded) return lines;
  loaded = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) lines = JSON.parse(raw) as CartLine[];
  } catch {
    // unreadable storage: start empty
  }
  return lines;
}

function write(next: CartLine[]) {
  lines = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: cart stays in memory
  }
  listeners.forEach((listener) => listener());
}

const store = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot: () => loadOnce(),
  getServerSnapshot: () => EMPTY,
};

/** "8 500 DA" → 8500. Prices are strings in the component layer. */
export function priceToNumber(price: string): number {
  return Number(price.replace(/[^\d]/g, '')) || 0;
}

function sameLine(line: CartLine, productId: string, shade?: string) {
  return line.product.id === productId && (line.shade ?? '') === (shade ?? '');
}

/** Most units of one line: what is in stock, and never more than the server's 20. */
function maxQuantity(product: Product): number {
  return Math.min(20, product.stock ?? 20);
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [isOpen, setOpen] = useState(false);
  const [reductions, setReductions] = useState<Reductions>();
  const [pricing, setPricing] = useState(true);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [promoCode, setPromoCode] = useState('');
  const [promoAttempt, setPromoAttempt] = useState(0);
  const refreshPrices = useCallback(() => setRevision(v => v + 1), []);
  const ids = [...new Set(items.map(line => line.product.id))].sort().join(',');

  useEffect(() => {
    try { setPromoCode(sessionStorage.getItem('eclora-promo') ?? ''); } catch { /* blocked storage */ }
  }, []);

  const applyPromo = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    setPromoCode(normalized);
    setPromoAttempt(attempt => attempt + 1);
    try {
      if (normalized) sessionStorage.setItem('eclora-promo', normalized);
      else sessionStorage.removeItem('eclora-promo');
    } catch { /* blocked storage */ }
  }, []);
  const removePromo = useCallback(() => applyPromo(''), [applyPromo]);

  const promoItems = items.map(line => ({ productId: line.product.id, quantity: line.quantity, shade: line.shade }));
  const validation = useAsyncData(
    () => promoCode && items.length && !pricing ? shopApi.validatePromo(promoCode, promoItems) : Promise.resolve(null),
    [promoCode, pricing, promoItems, items.map(line => [line.product.price, line.product.basePriceValue]), reductions, revision, promoAttempt],
  );
  const promo = promoCode && !pricing ? validation.data : null;
  const promoPending = !!promoCode && (pricing || validation.loading);
  const displayItems = promo ? items.map(line => ({
    ...line,
    product: { ...line.product, price: formatDA(line.product.basePriceValue ?? priceToNumber(line.product.price)), originalPrice: undefined },
  })) : items;
  const subtotal = promo?.subtotal ?? displayItems.reduce((sum, line) => sum + priceToNumber(line.product.price) * line.quantity, 0);
  const discount = promo?.discount ?? 0;

  useEffect(() => {
    let cancelled = false;
    setPricing(true); setPricingError(null);
    Promise.all([
      shopApi.settings(),
      ids ? shopApi.products({ ids, limit: 500 }) : Promise.resolve({ products: [] }),
    ]).then(([settings, result]) => {
      if (cancelled) return;
      setReductions(settings.reductions ?? defaultReductions);
      const fresh = new Map(result.products.map(product => [product.id, toProduct(product)]));
      let unavailable = false;
      const next = lines.map(line => {
        const product = fresh.get(line.product.id);
        const reference = line.shade ? product?.shades?.find(ref => ref.name === line.shade || ref.id === line.shade) : undefined;
        if (!product || (line.shade && !reference)) { unavailable = true; return line; }
        return { ...line, product: { ...product, ...(reference ? { stock: reference.stock, image: reference.images?.[0] ?? product.image } : {}) } };
      });
      if (JSON.stringify(next) !== JSON.stringify(lines)) write(next);
      if (unavailable) setPricingError('Un produit ou une référence n’est plus disponible. Retirez-le du panier pour continuer.');
    }).catch(() => {
      if (!cancelled) setPricingError('Impossible de vérifier les prix. Réessayez avant de commander.');
    }).finally(() => { if (!cancelled) setPricing(false); });
    return () => { cancelled = true; };
  }, [ids, isOpen, revision]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') refreshPrices(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [refreshPrices]);

  const add = useCallback((product: Product, shade?: string, quantity = 1) => {
    const max = maxQuantity(product);
    if (max <= 0) return;
    const existing = lines.find((l) => sameLine(l, product.id, shade));
    write(
      existing
        ? lines.map((l) => (sameLine(l, product.id, shade) ? { ...l, product, quantity: Math.min(max, l.quantity + quantity) } : l))
        : [...lines, { product, quantity: Math.min(max, quantity), shade }]
    );
    setOpen(true);
  }, []);

  const updateQuantity = useCallback((productId: string, delta: number, shade?: string) => {
    write(
      lines
        .map((l) => (sameLine(l, productId, shade) ? { ...l, quantity: Math.min(maxQuantity(l.product), l.quantity + delta) } : l))
        .filter((l) => l.quantity > 0)
    );
  }, []);

  const remove = useCallback((productId: string, shade?: string) => {
    write(lines.filter((l) => !sameLine(l, productId, shade)));
  }, []);

  const clear = useCallback(() => { write([]); removePromo(); }, [removePromo]);

  const value: CartApi = {
    promo, promoCode, promoError: validation.error, promoPending, applyPromo, removePromo,
    discount, total: subtotal - discount,
    reductions, pricing, pricingError, refreshPrices,
    items: displayItems,
    count: items.reduce((sum, l) => sum + l.quantity, 0),
    subtotal,
    add,
    updateQuantity,
    remove,
    clear,
    isOpen,
    setOpen,
    ready: loaded,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
