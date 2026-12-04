# Eclora

E-commerce beauty store for Algeria: storefront + admin panel (one Next.js app) and a REST API
backed by PostgreSQL. UI in French, prices in dinars (DA), delivery to the 58 wilayas.

```
Eclora/
├── docker-compose.yml   PostgreSQL 16 + pgAdmin
├── backend/             Express + Prisma API        → :4000
└── front-end/           Next.js: shop + /admin      → :3000
```

## Start everything

### Surprise reveal — 5 December 2026

Until **5 December 2026 at 10:00 AM Africa/Algiers** (5 December at 09:00 UTC),
the public website shows a full-page countdown. Next.js Proxy also gates direct
category, product, account and checkout links. Public `/api/shop/*` requests return
503 with a launch date and no-store headers, while `/admin`, admin APIs, uploads
and `/api/health` remain available. `/api/launch` supplies the server clock.

The page and API check the cutoff on every request, so reopening needs no cron
job, deployment or restart. Open countdown tabs check the server and reload the
homepage once the shop opens. There is no public bypass parameter or unsigned cookie.

For a private preview, the owner can open **`/test`**. It uses the existing admin
login and sets an eight-hour, signed, HttpOnly cookie in that browser. The API
verifies the owner's current active role before admitting preview requests;
other visitors still see the countdown. Preview covers navigation and server-rendered
product content, and never grants admin API access. Admin logout clears the cookie.

In **Paramètres → Boutique → Compte à rebours d’ouverture**, owners and admins
can switch the countdown off to open the shop immediately, or back on before
the scheduled opening. The switch saves automatically, persists in PostgreSQL,
and applies to public pages and APIs. After the deadline the shop stays open.
Apply the `20261204150000_countdown_switch` migration before deploying this feature.

The original supplied logo is `front-end/public/images/Eclora Horizontal.svg`;
the page crops its extra canvas with CSS without changing the SVG. The curtain
artwork and generation prompt are documented in `output/imagegen/README.md`.

`STOREFRONT_LAUNCH_AT` optionally overrides the cutoff for local tests. If used,
set the same ISO date on **both** Next.js and the backend. An invalid value falls
back to the December opening date. Run `npm test` in `backend` and
`node ../backend/node_modules/tsx/dist/cli.mjs --test tests/storefront-launch.test.ts`
in `front-end` to verify the gate and exact reopening boundary.

```bash
# 1. Database + pgAdmin (needs Docker Desktop running)
docker compose up -d

# 2. API
cd backend
npm install
npm run prisma:generate
npm run prisma:push     # create the tables
npm run seed            # demo catalogue, orders, staff
npm run dev             # http://localhost:4000

# 3. Website (new terminal)
cd front-end
npm install
npm run dev             # http://localhost:3000
```

| What | Where | Login |
|---|---|---|
| Storefront | http://localhost:3000 | none needed — ordering works without an account |
| Admin | http://localhost:3000/admin | `admin@eclora.dz` / `admin123` (owner), `support@eclora.dz` / `support123` |
| API | http://localhost:4000/api/health | — |
| pgAdmin | http://localhost:5050 | `admin@eclora.dz` / `admin` (server preloaded; DB password `eclora`) |

The database listens on **port 5433** on your machine, because your Homebrew `postgresql@15`
already uses 5432. Connection string: `postgresql://eclora:eclora@localhost:5433/eclora`.

You can also connect the pgAdmin 4 desktop app: host `localhost`, port `5433`, database `eclora`,
user `eclora`, password `eclora`.

## Editable About and Contact pages

The public `/a-propos` and `/contact` pages load their content on every request.
Edit their French text, values, photos and opening hours in **Paramètres → Pages
du site**. Photos use the existing R2 uploader; contact details also update the
footer. Page saves use `/api/admin/settings/pages` and preserve payment and
delivery settings. The pages include scroll reveals with reduced-motion support
and remain readable without JavaScript. The header links to both pages; order
tracking remains available from the footer and help page.

Apply `backend/prisma/migrations/20261114220000_editable_pages/migration.sql`
with `prisma db execute --file ... --schema prisma/schema.prisma` on an existing
database, then regenerate Prisma and rebuild both services. This adds only the
JSON page-content column and preserves the current settings and catalogue.

Default campaign imagery uses the supplied Eclora/Gracias campaign and product
photos as references. Optimized WebP files live in `front-end/public/images/`;
the original generated PNGs and final prompts are in `output/imagegen/`.
The About and Contact pages use white, neutral grey, black and Eclora orange.
Images can still be replaced from the page editor at any time.

The Contact page includes a real message form. Requests are saved privately in
PostgreSQL and managed under **Paramètres → Messages** (read/unread, email reply
link, delete and pagination). They are not automatically sent by email. The
public endpoint `/api/shop/contact` validates fields, uses a honeypot and limits
submissions per IP. The inbox requires a manager account.

Configure the form headings, labels, confirmation and visibility in **Paramètres
→ Pages du site → Contact**. Configure the floating message button in **Paramètres
→ Messages**: WhatsApp, telephone and Viber each take their own international
number (for example `+213 555 12 34 56`). The button opens a compact list of the
configured channels; blank channels are hidden. If all three are blank, or the
button is disabled, it stays hidden. Numbers use the existing `StoreSettings.pages`
JSON through `/api/admin/settings/messaging`, without a new database migration.
Saving page copy preserves numbers configured in Messages.

Apply `backend/prisma/migrations/20261114220000_contact_messages/migration.sql`
and regenerate Prisma before deploying the contact API. This only adds the
message table and its index; existing page content and catalogue data remain.
Channel links follow [WhatsApp click-to-chat](https://faq.whatsapp.com/5913398998672934)
and [Viber deep links](https://developers.viber.com/tools/deep-links/index.html).

## Ordering without an account

Product variants are shown as **Référence** in the admin and storefront. Each
reference has its own name, stock, and optional image gallery uploaded through
the existing R2 upload endpoint. Product pages initially show the general gallery
with a **Choisir une option** reference dropdown; a reference must be selected
before adding to the cart. Choosing a reference changes the main image while
the thumbnails continue to show the general product images. Its first image
and name are preserved in the cart and order. General images support multiple
file uploads in one selection. References without
images use the general product gallery. Existing color values remain compatible
internally but are no longer displayed or required in the editor.

For an existing database created with `prisma db push`, apply the additive
`backend/prisma/migrations/20261114170000_reference_images/migration.sql` using
`prisma db execute --file ... --schema prisma/schema.prisma`, then regenerate the
Prisma client and rebuild the API. Do not reset or seed a live database. Run
`npm test` in `backend` for reference selection and checkout image checks.

Customers order as guests: cart → `/commande` (name, phone, wilaya, commune, address, delivery
type, payment) → confirmation with an order number → `/suivi` to track it using the number plus
the phone number. A `Client` record is created or reused, matched on phone, and flagged
`isGuest`, so the admin still sees one history per customer.

The server never trusts the browser: prices, shipping fees, discounts and stock are all
recomputed from the database when the order is placed.

## How the pieces connect

- Admin screens call `front-end/src/lib/admin/api/index.ts` → `/api/admin/*` (JWT in the
  `Authorization` header; roles OWNER / ADMIN / EDITOR / SUPPORT are enforced server-side).
- Storefront pages call `front-end/src/lib/shop/api.ts` → `/api/shop/*` (public).
- What the admin changes — products, categories, banners, home carousels, promo codes,
  delivery prices, the announcement bar — appears on the storefront immediately.

## Useful commands

```bash
cd backend
npm run seed            # reset to demo data (deletes existing orders/products)
npm run prisma:studio   # browse the database in the browser
npm run prisma:push     # apply schema changes during development

# Create an admin account, or reset a forgotten password. Safe on a live shop:
# unlike `seed`, it only touches the one AdminUser row.
ADMIN_EMAIL=admin@eclora.dz ADMIN_PASSWORD='…' npm run admin:create

docker compose down     # stop database + pgAdmin
docker compose down -v  # ... and delete all data
```

## Publishing the artwork to the server

### Cloudflare R2 uploads

To store new admin uploads in Cloudflare R2, set `R2_BUCKET`, `R2_ENDPOINT`,
`R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in the backend's server-only `.env`
(see `backend/.env.example`), then build and restart the API. Give the credentials
Object Read & Write access restricted to that bucket. The Cloudflare API token
value is not needed by the application.

The bucket can remain private. New files are stored under `uploads/` in R2, and
the API streams them through the existing `/uploads/<filename>` URLs. Existing
local files continue to work; they are not moved or deleted. The upload limit is
still 5 MB, and only authenticated admins can upload. No frontend rebuild or DNS
change is required. Reads still pass through the VPS, so this setup offloads disk
storage while the VPS continues to handle image traffic.

Leave all four R2 variables empty for local disk storage. If only some are set,
the API refuses to start to avoid silently storing production images on disk.

The homepage fetches current public content on the Next.js server before rendering
the first banner, products, and category navigation. `API_INTERNAL_URL` defaults
to `http://127.0.0.1:4000`; set it when the API runs on a different host. Homepage
data uses `no-store`, so an admin edit is reflected on the next page request.
Storefront image components resize local/R2 images through Next.js, which caches
WebP variants and serves the appropriate width for the screen. The original R2
files are retained. Other pasted external image URLs remain supported directly.

Product pages also read the local API on the Next.js server, with a five-second
timeout and no persistent product cache. The initial HTML includes the title,
price, availability, and responsive main image, which loads eagerly at high
priority. General thumbnails remain unchanged when a reference is selected;
only the main image changes. Gallery and sticky-bar images use the same resize
cache as storefront cards instead of downloading full-size upload originals.

Recommendations use `/api/shop/products/:idOrSlug/related` independently when
their section approaches the viewport. This returns up to 12 active products,
preferring the same subcategory and then the same category, without descriptions
or reference photos. A failed recommendation request does not hide the product.
Product links prefetch the complete route on hover, keyboard focus, or touch,
with a 30-second browser route cache. Categories and brands are shared for up to
60 seconds between mounts. Concurrent settings requests share one in-flight
read; subsequent visits request current settings. Checkout still recalculates
prices and validates stock on the server.

### Rotating announcement bar

In **Paramètres → Boutique → Bandeau d’annonce**, enable the bar, add up to three
texts with **Ajouter un texte**, and choose the display duration (1–60 seconds,
default 6). The preview uses the same upward slide as the storefront. Save with
**Enregistrer**. One message stays static; several messages loop in order.
Empty messages are skipped. The bar reserves enough height for the longest text
on mobile and respects reduced-motion preferences.

Apply `20261204160000_rotating_announcements` before deploying. The existing
single announcement is retained and used until multiple texts are saved.

### Admin catalogue performance

The Products screen uses `/api/admin/products/page` (25 items by default) with
server-side name/SKU/brand search, category/status/stock filters, bounded page
sizes and stable ordering. Its response contains only table fields and a
reference count. The original full-list endpoint remains available to existing
product selectors. Page selections apply only to the currently displayed page.

Admin thumbnails and editor/reference image previews use cached Next.js image
resizing with lazy loading; the uploaded originals stay intact. Categories and
brands share a 60-second in-memory cache keyed by the admin session, invalidate
after reference-data edits, and retry failed requests. Product details, prices
and stock always load fresh. Superseded list/search requests are cancelled.

Run `npm test` in `backend` and
`node ../backend/node_modules/tsx/dist/cli.mjs --test tests/admin-reference-cache.test.ts tests/storefront-launch.test.ts`
in `front-end` for the relevant checks.

### Existing media deployment scripts

Product and banner images are files in `backend/uploads/`; the titles and the rows that
point at those files live in the database. Copying images alone is not enough — the rows
have to reference them, which is what `backend/npm run media:sync` does.

`scripts/deploy-media.sh` does the whole job against the VPS. Three idempotent steps:

```bash
export ECLORA_SSH_PASS='…'            # or use an SSH key, see below

scripts/deploy-media.sh --dry-run     # show what would change, touch nothing
scripts/deploy-media.sh               # files + nginx + db, then verify over HTTPS
scripts/deploy-media.sh files         # just rsync the images
scripts/deploy-media.sh db            # just re-point the product/banner rows
```

The `nginx` step adds a `location /uploads/` block that proxies straight to the API on
port 4000. Without it `/uploads/<file>` falls through to Next.js, whose rewrite sends it
back to the public domain, so the request loops through nginx until it times out — the
images never load even when the files are present. `front-end/next.config.ts` now targets
`127.0.0.1:4000` directly, which fixes the same loop for new deployments; override it with
`API_INTERNAL_URL` only when the API runs on a different machine.

The script never passes `--delete` to rsync, so images uploaded through the live admin
panel are left alone.

### Standing up a new server

`scripts/provision-server.sh --host <ip>` takes a bare Ubuntu box to a running install:
Node, PostgreSQL, nginx, pm2 and certbot; the `eclora` role and database; the application
and its environment files; dependencies, schema, builds and services; and the vhost.

```bash
export ECLORA_SSH_PASS='…'
scripts/provision-server.sh --host 1.2.3.4 --dry-run   # list the steps
scripts/provision-server.sh --host 1.2.3.4             # all of them
scripts/provision-server.sh --host 1.2.3.4 build services   # just these
```

Every step is idempotent, so a failed run can simply be repeated. Data and TLS are
separate, and the other scripts all take `ECLORA_HOST`, so the full sequence is:

```bash
scripts/provision-server.sh --host 1.2.3.4
ECLORA_HOST=1.2.3.4 scripts/push-database.sh --confirm
ECLORA_HOST=1.2.3.4 scripts/deploy-media.sh
ECLORA_HOST=1.2.3.4 scripts/add-domain.sh ecloraalgerie.com --apply
```

Point the domain's DNS at the new server before that last command.

### Adding a domain

`scripts/add-domain.sh <domain>` checks DNS and prints the records to create; with
`--apply` it adds the names to nginx, expands the Let's Encrypt certificate to cover
them, adds the new origins to `CORS_ORIGIN`, and reloads.

```bash
scripts/add-domain.sh ecloraalgerie.com            # DNS check only
scripts/add-domain.sh ecloraalgerie.com --apply    # nginx + certificate
```

DNS must already point at the server — Let's Encrypt validates over HTTP, so the script
refuses to request a certificate before then rather than letting certbot fail obscurely.

The browser calls the API at the relative path `/api`, so moving the site to a new domain
needs no rebuild. Setting `NEXT_PUBLIC_API_URL` to an absolute URL re-introduces that
coupling, because Next.js inlines `NEXT_PUBLIC_*` into the bundle at build time — leave it
unset, or set it to `/api`.

### Pushing the local database up

`scripts/push-database.sh` replaces the **entire** production database with a dump of the
local one — admin accounts, orders, clients, catalogue. It is destructive, so it refuses to
run without `--confirm`, and it dumps production to `/root/eclora-prod-backup-<stamp>.sql.gz`
before restoring anything.

```bash
scripts/push-database.sh --dry-run    # dump locally, report sizes, send nothing
scripts/push-database.sh --confirm    # overwrite production
```

If every database-backed route starts returning 500 while `/api/health` still returns 200,
the restore left the tables owned by `postgres` and the app role cannot read them.
`scripts/fix-db-permissions.sh` reports the ownership, and `--apply` hands it back:

```bash
scripts/fix-db-permissions.sh           # show who owns what
scripts/fix-db-permissions.sh --apply   # give it to the app role, restart the API
```

Rolling back is one command on the server:

```bash
gunzip -c /root/eclora-prod-backup-<stamp>.sql.gz | sudo -u postgres psql -d eclora
```

Note that `backend/.env` points at **port 5432**, a local Homebrew PostgreSQL — not the
Docker container on 5433 described at the top of this file. The dump follows whatever
`DATABASE_URL` says, so it picks up the database the app actually uses.

Host, user, domain and app path default to the current VPS and can be overridden with
`ECLORA_HOST`, `ECLORA_USER`, `ECLORA_DOMAIN` and `ECLORA_APP_DIR`. Prefer an SSH key over
the password — `scripts/deploy-media.sh --install-key` generates one and authorises it, and
the script uses it automatically once present. Note that repeated password logins can trip
fail2ban and lock port 22 for a few minutes.

## Storefront performance

- Carousel and promotion photos activate near the viewport; horizontal clipping
  is included. Off-screen/hidden-tab autoplay pauses and respects reduced motion.
- Product links prepare the complete route and matching main-photo size on
  hover, focus or touch. Data Saver/2G skips speculative requests. Product pages
  have a loading skeleton; prices, stock and checkout still use fresh API reads.
- Public navigation labels/settings share a 60-second browser cache, seeded
  from homepage SSR data. Admin category, brand and settings saves invalidate it
  across tabs in the same browser. Checkout does not use this settings cache.
- The API caches immutable R2 originals under `backend/.cache/r2-originals`,
  with a 512 MiB image budget. Concurrent reads share one download; a restart
  retains cached files. Disk errors fall back to the R2 stream. R2 stays private
  and remains the source of truth. Keep `.cache` outside disposable releases.
- Preserve `front-end/.next/cache/images` across releases. Mobile fallback hero
  crops are fingerprinted WebP files; their 22% focal point matches the artwork.
- The VPS currently serves images directly. An external Cloudflare CDN still
  requires access to the domain's Cloudflare/DNS configuration; the R2 upload
  credential alone does not provide that. Cache only public image assets, never
  admin, account, cart/checkout responses or the launch/preview gate.

## Not done yet

- Customer accounts (sign-up / login / order history). Guests can order and track today.
- Image upload: product and banner images are URLs for now.
- Online card payment: CIB is a placeholder, it needs a SATIM integration.
- Emails and SMS notifications.
