// The admin's data layer: every screen talks to the backend only through `api`.
// Signatures are unchanged from the mock version, so screens needed no edits.
import type {
  AdminUser,
  Banner,
  Brand,
  Category,
  ClientStatus,
  ClientWithStats,
  DeliveryCommune,
  HomeSection,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductInput,
  PromoCode,
  Review,
  ReviewStatus,
  ShippingRate,
  StoreSettings,
  Subcategory,
  YalidineStatus,
} from '@/types/admin';
import { invalidatePublicResources } from '@/lib/public-resource';

// Relative by default — see the note in src/lib/shop/api.ts.
const BASE = process.env.NEXT_PUBLIC_API_URL ?? '/api';
const TOKEN_KEY = 'eclora-admin-token';

export class ApiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Token to use instead of the stored one (during login). */
  token?: string;
  signal?: AbortSignal;
}

const referenceCache = new Map<string, { expires: number; value: Promise<unknown> }>();

/** Share short-lived reference data within this signed-in session only. */
function referenceData<T>(path: string): Promise<T> {
  const key = `${readToken() ?? ''}:${path}`;
  const cached = referenceCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value as Promise<T>;
  const value = request<T>(path);
  referenceCache.set(key, { expires: Date.now() + 60_000, value });
  void value.catch(() => { if (referenceCache.get(key)?.value === value) referenceCache.delete(key); });
  return value;
}

async function request<T>(path: string, { method = 'GET', body, token, signal }: RequestOptions = {}): Promise<T> {
  const auth = token ?? readToken();
  let response: Response;

  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal,
    });
  } catch {
    if (signal?.aborted) throw new DOMException('Requête annulée', 'AbortError');
    throw new ApiError('Serveur injoignable. Le backend est-il démarré ?', 0);
  }

  if (response.ok && method !== 'GET' && /^\/admin\/(categories|brands)(\/|$)/.test(path)) referenceCache.clear();
  if (response.ok && method !== 'GET' && /^\/admin\/(categories|brands|settings)(\/|$)/.test(path)) invalidatePublicResources();
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : 'Erreur serveur';
    throw new ApiError(message, response.status);
  }
  return data as T;
}

/**
 * Uploads a file as multipart/form-data. The Content-Type header is left unset
 * on purpose so the browser adds the multipart boundary itself.
 */
async function upload<T>(path: string, file: File): Promise<T> {
  const auth = readToken();
  const form = new FormData();
  form.append('file', file);

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: form,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Serveur injoignable. Le backend est-il démarré ?', 0);
  }

  const text = await response.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : 'Envoi impossible';
    throw new ApiError(message, response.status);
  }
  return data as T;
}

// ─── Uploads ────────────────────────────────────────────────────────────────
export interface UploadedFile {
  url: string;
  filename: string;
  size: number;
}

const uploads = {
  /** Sends an image from the admin's computer, returns its public URL. */
  image: (file: File) => upload<UploadedFile>('/admin/uploads', file),
};

// ─── Auth ───────────────────────────────────────────────────────────────────
const auth = {
  startPreview: () => request<{ ok: true }>('/admin/auth/preview', { method: 'POST' }),
  endPreview: () => request<void>('/admin/auth/preview', { method: 'DELETE' }),
  login: (email: string, password: string) =>
    request<{ token: string; user: AdminUser }>('/admin/auth/login', { method: 'POST', body: { email, password } }),
  me: (token: string) => request<AdminUser>('/admin/auth/me', { token }),
};

// ─── Dashboard ──────────────────────────────────────────────────────────────
interface DashboardSummary {
  revenue14d: number;
  orders14d: number;
  averageOrder: number;
  todayOrders: number;
  pendingOrders: number;
  clientsCount: number;
  pendingReviews: number;
  lowStock: Product[];
  revenueByDay: { date: string; revenue: number; orders: number }[];
  statusCounts: Partial<Record<OrderStatus, number>>;
  topProducts: { product: Product; quantity: number }[];
  recentOrders: Order[];
}

const dashboard = {
  summary: () => request<DashboardSummary>('/admin/dashboard/summary'),
  alerts: () =>
    request<{ pendingOrders: number; pendingReviews: number; outOfStock: number; lowStock: number }>(
      '/admin/dashboard/alerts'
    ),
};

// ─── Products ───────────────────────────────────────────────────────────────
export type ProductListRow = Pick<Product, 'id' | 'name' | 'sku' | 'images' | 'brandId' | 'categoryId' | 'price' | 'compareAtPrice' | 'stock' | 'lowStockThreshold' | 'status'> & { referenceCount: number };
export interface ProductPageQuery { page?: number; limit?: number; q?: string; categoryId?: string; brandId?: string; status?: '' | Product['status']; stock?: '' | 'low' | 'out' }
export interface ProductPage { items: ProductListRow[]; total: number; catalogueTotal: number; page: number; pages: number; limit: number }

const products = {
  page: (query: ProductPageQuery, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value !== '' && value !== undefined) params.set(key, String(value));
    return request<ProductPage>(`/admin/products/page?${params}`, { signal });
  },
  list: () => request<Product[]>('/admin/products'),
  get: (id: string) => request<Product>(`/admin/products/${id}`),
  create: (input: ProductInput) => request<Product>('/admin/products', { method: 'POST', body: input }),
  update: (id: string, input: ProductInput) => request<Product>(`/admin/products/${id}`, { method: 'PUT', body: input }),
  remove: (id: string) => request<void>(`/admin/products/${id}`, { method: 'DELETE' }),
  bulkStatus: (ids: string[], status: Product['status']) =>
    request<void>('/admin/products/bulk-status', { method: 'PATCH', body: { ids, status } }),
};

// ─── Categories ─────────────────────────────────────────────────────────────
type CategoryInput = Omit<Category, 'id' | 'position' | 'subcategories'> & { id?: string };

const categories = {
  list: () => referenceData<Category[]>('/admin/categories'),
  save: ({ id, ...body }: CategoryInput) =>
    id
      ? request<Category>(`/admin/categories/${id}`, { method: 'PUT', body })
      : request<Category>('/admin/categories', { method: 'POST', body }),
  remove: (id: string) => request<void>(`/admin/categories/${id}`, { method: 'DELETE' }),
  move: (id: string, direction: -1 | 1) =>
    request<void>(`/admin/categories/${id}/move`, { method: 'PATCH', body: { direction } }),
  saveSubcategory: (categoryId: string, sub: { id?: string; name: string }) =>
    sub.id
      ? request<Subcategory>(`/admin/categories/${categoryId}/subcategories/${sub.id}`, {
          method: 'PUT',
          body: { name: sub.name },
        })
      : request<Subcategory>(`/admin/categories/${categoryId}/subcategories`, {
          method: 'POST',
          body: { name: sub.name },
        }),
  removeSubcategory: (categoryId: string, subId: string) =>
    request<void>(`/admin/categories/${categoryId}/subcategories/${subId}`, { method: 'DELETE' }),
};

// ─── Brands ─────────────────────────────────────────────────────────────────
const brands = {
  list: () => referenceData<Brand[]>('/admin/brands'),
  save: ({ id, ...body }: Omit<Brand, 'id' | 'slug'> & { id?: string }) =>
    id ? request<Brand>(`/admin/brands/${id}`, { method: 'PUT', body }) : request<Brand>('/admin/brands', { method: 'POST', body }),
  remove: (id: string) => request<void>(`/admin/brands/${id}`, { method: 'DELETE' }),
};

// ─── Orders ─────────────────────────────────────────────────────────────────
const orders = {
  list: () => request<Order[]>('/admin/orders'),
  removeMany: (ids: string[]) => request<{ deletedCount: number }>('/admin/orders', { method: 'DELETE', body: { ids } }),
  get: (id: string) => request<Order>(`/admin/orders/${id}`),
  updateStatus: (id: string, status: OrderStatus, note?: string) =>
    request<Order>(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status, note } }),
  update: (
    id: string,
    patch: Partial<Pick<Order, 'adminNote' | 'trackingNumber' | 'customerPhone' | 'address' | 'commune'>> & {
      paymentStatus?: PaymentStatus;
    }
  ) => request<Order>(`/admin/orders/${id}`, { method: 'PATCH', body: patch }),
};

// ─── Clients ────────────────────────────────────────────────────────────────
const clients = {
  list: () => request<ClientWithStats[]>('/admin/clients'),
  get: (id: string) => request<{ client: ClientWithStats; orders: Order[] }>(`/admin/clients/${id}`),
  update: (id: string, patch: { status?: ClientStatus; adminNote?: string }) =>
    request<ClientWithStats>(`/admin/clients/${id}`, { method: 'PATCH', body: patch }),
  setPassword: (id: string, password: string) =>
    request<void>(`/admin/clients/${id}/password`, { method: 'PUT', body: { password } }),
};

// ─── Reviews ────────────────────────────────────────────────────────────────
const reviews = {
  list: () => request<Review[]>('/admin/reviews'),
  setStatus: (id: string, status: ReviewStatus) =>
    request<Review>(`/admin/reviews/${id}/status`, { method: 'PATCH', body: { status } }),
  remove: (id: string) => request<void>(`/admin/reviews/${id}`, { method: 'DELETE' }),
};

// ─── Banners ────────────────────────────────────────────────────────────────
const banners = {
  list: () => request<Banner[]>('/admin/banners'),
  save: ({ id, position: _position, ...body }: Omit<Banner, 'id' | 'position'> & { id?: string; position?: number }) =>
    id ? request<Banner>(`/admin/banners/${id}`, { method: 'PUT', body }) : request<Banner>('/admin/banners', { method: 'POST', body }),
  toggle: (id: string) => request<Banner>(`/admin/banners/${id}/toggle`, { method: 'PATCH' }),
  move: (id: string, direction: -1 | 1) =>
    request<void>(`/admin/banners/${id}/move`, { method: 'PATCH', body: { direction } }),
  remove: (id: string) => request<void>(`/admin/banners/${id}`, { method: 'DELETE' }),
};

// ─── Home sections ──────────────────────────────────────────────────────────
const homeSections = {
  layout: () => request<string[]>('/admin/home-sections/layout'),
  saveLayout: (order: string[]) => request<string[]>('/admin/home-sections/layout', { method: 'PUT', body: order }),
  list: () => request<HomeSection[]>('/admin/home-sections'),
  save: ({
    id,
    position: _position,
    ...body
  }: Omit<HomeSection, 'id' | 'position'> & { id?: string; position?: number }) =>
    id
      ? request<HomeSection>(`/admin/home-sections/${id}`, { method: 'PUT', body })
      : request<HomeSection>('/admin/home-sections', { method: 'POST', body }),
  move: (id: string, direction: -1 | 1) =>
    request<void>(`/admin/home-sections/${id}/move`, { method: 'PATCH', body: { direction } }),
  remove: (id: string) => request<void>(`/admin/home-sections/${id}`, { method: 'DELETE' }),
};

// ─── Promo codes ────────────────────────────────────────────────────────────
const promoCodes = {
  list: () => request<PromoCode[]>('/admin/promo-codes'),
  save: ({ id, usedCount: _used, ...body }: Omit<PromoCode, 'id' | 'usedCount'> & { id?: string; usedCount?: number }) =>
    id
      ? request<PromoCode>(`/admin/promo-codes/${id}`, { method: 'PUT', body })
      : request<PromoCode>('/admin/promo-codes', { method: 'POST', body }),
  remove: (id: string) => request<void>(`/admin/promo-codes/${id}`, { method: 'DELETE' }),
};

// ─── Delivery ───────────────────────────────────────────────────────────────
const shipping = {
  list: () => request<ShippingRate[]>('/admin/shipping-rates'),
  saveAll: (rates: ShippingRate[]) => request<void>('/admin/shipping-rates', { method: 'PUT', body: rates }),
};

// ─── Yalidine ───────────────────────────────────────────────────────────────
const yalidine = {
  status: () => request<YalidineStatus>('/admin/yalidine/status'),
  sync: (applyPrices: boolean) => request<YalidineStatus['sync']>('/admin/yalidine/sync', { method: 'POST', body: { applyPrices } }),
  communes: (wilayaCode: number) => request<DeliveryCommune[]>(`/admin/yalidine/communes/${wilayaCode}`),
  saveCommunes: (rows: Pick<DeliveryCommune, 'id' | 'homePrice' | 'stopdeskPrice' | 'isDeliverable'>[]) =>
    request<void>('/admin/yalidine/communes', { method: 'PUT', body: rows }),
  createParcel: (orderId: string) => request<Order>(`/admin/yalidine/orders/${orderId}/parcel`, { method: 'POST', body: {} }),
  refreshParcel: (orderId: string) => request<Order>(`/admin/yalidine/orders/${orderId}/refresh`, { method: 'POST', body: {} }),
};

// ─── Settings & team ────────────────────────────────────────────────────────
const settings = {
  reductions: () => request<import('@/lib/reductions').Reductions>('/admin/settings/reductions'),
  saveReductions: (value: import('@/lib/reductions').Reductions) => request<import('@/lib/reductions').Reductions>('/admin/settings/reductions', { method: 'PUT', body: value }),
  launch: () => request<{ enabled: boolean; opensAt: string }>('/admin/settings/launch'),
  saveLaunch: (enabled: boolean) => request<{ enabled: boolean; opensAt: string }>('/admin/settings/launch', { method: 'PUT', body: { enabled } }),
  get: () => request<StoreSettings>('/admin/settings'),
  save: (value: StoreSettings) => request<StoreSettings>('/admin/settings', { method: 'PUT', body: value }),
  messaging: () => request<import('@/lib/contact-channels').MessagingSettings>('/admin/settings/messaging'),
  saveMessaging: (value: import('@/lib/contact-channels').MessagingSettings) =>
    request<import('@/lib/contact-channels').MessagingSettings>('/admin/settings/messaging', { method: 'PUT', body: value }),
  savePages: (value: { pages: import('@/lib/site-pages').SitePages; contactEmail: string; contactPhone: string; address: string }) =>
    request<StoreSettings>('/admin/settings/pages', { method: 'PUT', body: value }),
  messages: (page = 1, filter: 'all' | 'unread' = 'all') =>
    request<{ items: import('@/types/admin').ContactMessage[]; total: number; unread: number; page: number; pages: number }>(`/admin/settings/messages?page=${page}&filter=${filter}`),
  markMessage: (id: string, isRead: boolean) => request<import('@/types/admin').ContactMessage>(`/admin/settings/messages/${encodeURIComponent(id)}`, { method: 'PATCH', body: { isRead } }),
  removeMessage: (id: string) => request<void>(`/admin/settings/messages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

const team = {
  list: () => request<AdminUser[]>('/admin/users'),
  save: ({
    id,
    ...body
  }: Omit<AdminUser, 'id' | 'createdAt' | 'lastLoginAt'> & { id?: string; password?: string }) =>
    id ? request<AdminUser>(`/admin/users/${id}`, { method: 'PUT', body }) : request<AdminUser>('/admin/users', { method: 'POST', body }),
  remove: (id: string) => request<void>(`/admin/users/${id}`, { method: 'DELETE' }),
};

export const api = {
  auth,
  dashboard,
  products,
  categories,
  brands,
  orders,
  clients,
  reviews,
  banners,
  homeSections,
  promoCodes,
  shipping,
  yalidine,
  settings,
  team,
  uploads,
};
