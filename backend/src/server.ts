import express from 'express';
import cors from 'cors';
import { env } from './lib/env.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { requireAdmin } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { productsRouter } from './routes/products.js';
import { brandsRouter, categoriesRouter } from './routes/catalog.js';
import { ordersRouter } from './routes/orders.js';
import { clientsRouter } from './routes/clients.js';
import { reviewsRouter } from './routes/reviews.js';
import { bannersRouter, homeSectionsRouter } from './routes/content.js';
import { promoCodesRouter, shippingRouter } from './routes/marketing.js';
import { settingsRouter, teamRouter } from './routes/settings.js';
import { dashboardRouter } from './routes/dashboard.js';
import { shopRouter } from './routes/storefront.js';
import { SVG_CSP } from './lib/svg.js';
import { uploadImagesRouter, uploadsRouter, UPLOAD_DIR } from './routes/uploads.js';
import { accountRouter } from './routes/account.js';
import { yalidineRouter } from './routes/yalidine.js';
import { startAutoSync } from './lib/yalidine.js';
import { publicContactRouter } from './routes/contact.js';
import { launchStatus, storefrontLaunchGate } from './lib/storefront-launch.js';

const app = express();
// nginx on the same host is the only proxy: trust it so req.ip is the visitor's
// address (the login rate limit counts per IP).
app.set('trust proxy', 'loopback');

app.use(cors({ origin: env.corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// Admin-uploaded images. Static, public to read: the storefront renders them.
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '365d', immutable: true, setHeaders: (res, file) => { res.setHeader('X-Content-Type-Options', 'nosniff'); if (file.endsWith('.svg')) res.setHeader('Content-Security-Policy', SVG_CSP); } }));
app.use('/uploads', uploadImagesRouter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'eclora-backend', time: new Date().toISOString() });
});

// Public storefront API — browsing and guest checkout, no account needed.
app.get('/api/launch', launchStatus);
app.use('/api/shop', storefrontLaunchGate);
app.use('/api/shop/account', accountRouter);
app.use('/api/shop/contact', publicContactRouter);
app.use('/api/shop', shopRouter);

// Admin API — everything below requires a valid admin token.
app.use('/api/admin/auth', authRouter);
app.use('/api/admin/dashboard', requireAdmin, dashboardRouter);
app.use('/api/admin/products', requireAdmin, productsRouter);
app.use('/api/admin/categories', requireAdmin, categoriesRouter);
app.use('/api/admin/brands', requireAdmin, brandsRouter);
app.use('/api/admin/orders', requireAdmin, ordersRouter);
app.use('/api/admin/clients', requireAdmin, clientsRouter);
app.use('/api/admin/reviews', requireAdmin, reviewsRouter);
app.use('/api/admin/banners', requireAdmin, bannersRouter);
app.use('/api/admin/home-sections', requireAdmin, homeSectionsRouter);
app.use('/api/admin/promo-codes', requireAdmin, promoCodesRouter);
app.use('/api/admin/shipping-rates', requireAdmin, shippingRouter);
app.use('/api/admin/settings', requireAdmin, settingsRouter);
app.use('/api/admin/users', requireAdmin, teamRouter);
app.use('/api/admin/uploads', requireAdmin, uploadsRouter);
app.use('/api/admin/yalidine', requireAdmin, yalidineRouter);

app.use(notFoundHandler);
app.use(errorHandler);

startAutoSync();

app.listen(env.port, () => {
  console.log(`▲ Eclora API  http://localhost:${env.port}`);
  console.log(`  shop  : /api/shop/*`);
  console.log(`  admin : /api/admin/*`);
  console.log(`  files : /uploads/*`);
});
