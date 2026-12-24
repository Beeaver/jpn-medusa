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
- **Channels**: Saleor channels are mirrored as Medusa sales channels. See "Channels" below.
- **URLs**: the same as on the Saleor storefront. The channel slug comes first
  (`/main/products/<handle>`), so links that already exist keep working. A path
  with no channel, such as `/products/x`, redirects into the default channel.
- **Beta**: `STOREFRONT_NOINDEX=true` sets noindex and a robots.txt that disallows everything.

## Design

The storefront uses published xsite packages from `verdaccio.xsite.live`: the Sports
header, hero, showcase and tile, plus the atoms used on the listing and product pages.

- Versions are pinned in `apps/storefront/package.json` to the ones on ui-builder's
  `production` branch. Check that branch before bumping: the registry's `latest` tag can
  point to a release that is not on it. Do not copy package source into this repo.
- The Sports product page (`pdp1`) is not on `production` yet, so the product page is
  composed here from production atoms.
- `src/lib/util/xsite.ts` maps Medusa products and prices to the package props.
- Colours and fonts are the CSS variables in `src/styles/globals.css`.
- Hrefs given to the packages go through `useLocalizedPath()`, and prices use the
  currency Medusa returns, so nothing is tied to one channel.
- Installing needs `XSITE_NPM_TOKEN` in the shell. Docker gets it as a build secret.

## Channels

A Saleor channel holds a currency, its countries, which products are listed,
prices and warehouses. Medusa splits that across several records:

| Saleor | Medusa |
| --- | --- |
| Channel | Sales channel, with its own publishable key |
| Channel currency and countries | Region (one per currency and country set) |
| Channel warehouses | Stock locations linked to the sales channel |
| Product channel listing | Product linked to the sales channel |
| Variant channel price | Variant price in the region's currency |

The channels are defined in `apps/backend/src/lib/channels/config.ts`, and
`main` is the default. Each channel's `handle` is its Saleor slug. The first
`db:migrate` creates everything in that file.

To add a channel later:

1. Add it to `config.ts`.
2. Deploy.
3. Run `npx medusa exec ./src/scripts/sync-channels.js` in the backend
   container. It only creates what is missing.
4. Give the channel's key a fixed value with `MEDUSA_PUBLISHABLE_KEY_<HANDLE>`.
5. Add the channel to `STOREFRONT_CHANNELS`.

Medusa allows each country in only one region. Two channels that both sell in
Nepal in NPR therefore share the Nepal region. If they need different prices
in the same currency, that takes price lists or a custom pricing rule, to be
decided when those channels are known.

The storefront picks the channel from the first URL segment. It sends that
channel's publishable key when it lists products and creates carts, so each
channel shows only its own products and its carts land in the right sales
channel.

## Staff access

Staff can be limited to the orders of one or more channels, as in Saleor. Set it
in the admin under Settings > Staff access, before or after inviting someone.

| | Full access | Limited to channels |
| --- | --- | --- |
| Orders, draft orders, payments, returns, claims, exchanges, exports | All | Own channels only: view and manage |
| Products, stock, customers, promotions, prices, store settings | View and change | View only |
| Managing staff, invites, API keys, workflows | Yes | No |

- Everybody who could sign in when this was deployed kept full access. Anyone
  added later sees no orders until an owner sets their access.
- In a store without an owner, the first person to sign in becomes one. The last
  owner cannot be limited or deleted. To get back in, run
  `npx medusa exec ./src/scripts/grant-full-access.js <email>` in the backend container.
- The limit is applied in the admin API by `apps/backend/src/lib/staff-access`, not
  only in the screens. `rules.ts` lists what limited staff may do; everything else
  is refused, so a new admin route is closed to them until it is added there.
- Access is stored by email, with sales channel ids, in the `staffAccess` module.
  Scripts such as the Saleor import should call `setStaffAccess()`. An order
  without a sales channel is visible to owners only.
- Secret API keys are not limited. Medusa's own roles (RBAC) are not used: they need
  an Enterprise licence and do not filter orders by channel.

## eSewa

1. At checkout the backend signs the ePay v2 form (HMAC-SHA256).
2. The browser posts that form to eSewa.
3. eSewa sends the customer back to `/api/esewa/success/<cartId>/<channel>` on the storefront.
4. Completing the cart calls eSewa's status API, and the order is created only
   when eSewa reports `COMPLETE`.

eSewa sends no webhook, so a customer who pays and closes the tab never comes
back to step 3. The worker runs `reconcile-esewa-payments` every 10 minutes.
It finds open carts with a pending eSewa session that haven't changed for 5
minutes, from the last 48 hours. It asks eSewa about them and completes the
carts eSewa reports as paid.

If the cart total changes after the form is posted, the session gets a new
transaction. It also keeps the earlier ones, so a payment already under way is
still found. If an earlier, lower total was paid, no order is placed and the
logs say to refund it. If an earlier, higher total was paid, the order is
placed and the logs note the overpayment.

eSewa has no refund API. Refunds made in the admin are only recorded, so finish
each one in the eSewa merchant portal.

`ESEWA_ENVIRONMENT=test` uses eSewa's public UAT merchant (`EPAYTEST`). The test
wallets are `9806800001` to `9806800005`, password `Nepal@123` and token `123456`.
For live payments, set `ESEWA_ENVIRONMENT=live`, `ESEWA_PRODUCT_CODE` and
`ESEWA_SECRET_KEY`.

## Deploy on Dokploy (beta)

The target is Dokploy at host.beeaver.co: project `07G7J8PFqKP6oUkNBFbw7`,
environment `SArwZyXCVe9SolUzJ2Ssx`.

1. In that environment, create a Compose service from this repository
   (branch `main`), with `docker-compose.yml` as the compose file.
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
# Optional, for more than one channel:
# NEXT_PUBLIC_CHANNELS=[{"slug":"main","country":"np","publishableKey":"pk_...","default":true}]
```

The store is then at http://localhost:8000/main.

Run the unit tests with `cd apps/backend && pnpm test:unit`. The staff access tests
against a real database are `DB_HOST=localhost DB_USERNAME=<user> DB_PASSWORD=<password> pnpm test:integration:http`.

## Not done yet

- Import of products, customers and orders from Saleor (phase 2).
