# Jersey Pasal Nepal on Medusa

Replacement for the Saleor store at jerseypasalnepal.com. It launches first at
beta.jerseypasalnepal.com and is self-hosted on Dokploy.

| Path | What |
| --- | --- |
| `apps/backend` | Medusa 2.25 server, admin (`/app`) and worker |
| `apps/storefront` | Next.js 15 storefront |
| `docker-compose.yml` | Postgres, Redis, backend, worker and storefront containers |

Both apps started from `templates/template-ecommerce-1` in Beeaver/ui-builder.

## What is set up

- **Store**: one region, Nepal, in NPR. Prices include tax, as on the current site.
- **Shipping**: Inside Valley NPR 150, Outside Valley NPR 250, and free pickup at
  Newroad (Kathmandu) or Pokhara. Seeded on the first `medusa db:migrate` by
  `apps/backend/src/migration-scripts/initial-data-seed.ts`.
- **Payments**: cash on delivery or pay at store (Medusa's manual provider), and
  eSewa ePay v2 (`apps/backend/src/modules/esewa`).
- **URLs**: no country prefix (`/products/<handle>`). Old Saleor URLs under
  `/main/...` get a 301 to the same path without `/main`.
- **Beta**: `STOREFRONT_NOINDEX=true` sets noindex and a robots.txt that disallows everything.

## Design

The storefront uses the published xsite Sports packages (header, hero, showcase,
tile, product page, filter and sort) from `verdaccio.xsite.live`. Update them with
`pnpm update --latest "@xsite/*"` in `apps/storefront`; do not copy their source here.

- `src/lib/util/xsite.ts` maps Medusa products and prices to the package props.
- Colours and fonts are the CSS variables in `src/styles/globals.css`.
- Hrefs given to the packages go through `useLocalizedPath()`, and prices use the
  currency Medusa returns, so nothing is tied to one region.
- Installing needs `XSITE_NPM_TOKEN` in the shell. Docker gets it as a build secret.

## eSewa

1. At checkout the backend signs the ePay v2 form (HMAC-SHA256).
2. The browser posts that form to eSewa.
3. eSewa sends the customer back to `/api/esewa/success/<cartId>` on the storefront.
4. Completing the cart calls eSewa's status API, and the order is created only
   when eSewa reports `COMPLETE`.

eSewa has no refund API. Refunds made in the admin are only recorded, so finish
each one in the eSewa merchant portal.

`ESEWA_ENVIRONMENT=test` uses eSewa's public UAT merchant (`EPAYTEST`). The test
wallets are `9806800001` to `9806800005`, password `Nepal@123` and token `123456`.
For live payments, set `ESEWA_ENVIRONMENT=live`, `ESEWA_PRODUCT_CODE` and
`ESEWA_SECRET_KEY`.

## Deploy on Dokploy (beta)

1. Create a Compose project from this repository, with `docker-compose.yml` as the compose file.
2. Paste `.env.example` into its Environment tab and fill in every value.
   Generate the secrets with `openssl rand -hex 32`.
3. Add two domains in Dokploy:
   - `beta.jerseypasalnepal.com` to service `storefront`, port 8000.
   - `api-beta.jerseypasalnepal.com` to service `backend`, port 9000.
4. In Cloudflare, point `beta` and `api-beta` at the Dokploy server.
5. Deploy. The backend runs its migrations and the store seed on first start.
6. Create the first admin user:
   `docker compose exec backend npx medusa user -e <email> -p <password>`.
   The admin is then at `https://api-beta.jerseypasalnepal.com/app`.
7. Redeploy the storefront once the backend is up, so the product pages are prebuilt.

The storefront bakes `NEXT_PUBLIC_*` values in at build time. Rebuild it after
changing `BACKEND_URL`, `STOREFRONT_URL` or `MEDUSA_PUBLISHABLE_KEY`.

## Local development

You need Postgres 16, Redis 7 and Node 22.22 or later.

```bash
cd apps/backend && cp ../../.env.example .env   # then edit DATABASE_URL, REDIS_URL, etc.
pnpm install && npx medusa db:migrate && pnpm dev          # http://localhost:9000

export XSITE_NPM_TOKEN=<read token>
cd apps/storefront && pnpm install && pnpm dev             # http://localhost:8000
```

Storefront `.env.local`:

```
MEDUSA_BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_MEDUSA_BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=<MEDUSA_PUBLISHABLE_KEY>
NEXT_PUBLIC_BASE_URL=http://localhost:8000
NEXT_PUBLIC_DEFAULT_REGION=np
```

Run the eSewa unit tests with `cd apps/backend && pnpm test:unit`.

## Not done yet

- Import of products, customers and orders from Saleor (phase 2).
