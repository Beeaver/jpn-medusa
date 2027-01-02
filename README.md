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
  Newroad (Kathmandu) or Pokhara. Both shops deliver at these prices, and each has its
  own delivery options in the admin, so change a price at both. One shop must have
  the whole bag in stock; if both do, Newroad sends it. Seeded on the first `medusa db:migrate` by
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

### Stock by channel

Inventory in the admin has a sales channel filter. With a channel chosen, the page lists
the sizes of that channel's products and counts only stock at the locations the channel
sells from. A location shared by two channels counts in both, because Medusa keeps stock
per location. Limited staff can use the filter too: it is not an access limit. The code
is in `apps/backend/src/lib/channel-stock` and `src/admin/widgets/stock-by-channel.tsx`.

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

## Signing in and quick checkout

Customers sign in with a 6-digit code or a link sent by email. A new email gets
an account. Passwords still work, including those from Saleor.

- **Setup**: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`
  on the backend. Port 465 uses TLS from the start; others must offer STARTTLS.
  Until `SMTP_HOST` and `SMTP_FROM` are set, the store shows passwords only.
  In development without them, emails are printed in the backend's log.
- **Limits**: a code and its link work once, for 10 minutes, with 5 tries at the
  code. One address gets an email every 30 seconds at most, 6 an hour and 15 a
  day; all addresses together 300 an hour. See `src/lib/email-sign-in/rules.ts`.
- **The link** signs in at once in the browser that asked for it. Elsewhere it
  shows a button, so that mail scanners don't use it up.
- **Unproven passwords**: the first time an email is proven, a password that was
  set on Medusa without proof stops working, and so do its open sessions.
  `stale-token.ts` checks this on every Store API request with a customer token.
- **Guest orders** with that email join the account at sign-in, and the latest
  delivery address is saved if the account has none.
- **Checkout** is one page (`layout="single"` of checkout1). For a signed-in customer
  it is filled in like their latest order: address, delivery and payment. If that
  delivery option isn't offered for the bag, or the order came from Saleor, they
  choose the delivery themselves.
- **Phone numbers** are optional to sign up, and needed to complete a profile and to
  place an order, delivery or pickup. The backend checks this too, before a payment
  starts and before the order (`src/lib/phone`). Orders created by staff, imported
  orders and orders already paid on eSewa go through without one.
- **Buy now** on the product page adds the item and opens checkout, together with
  anything already in the bag. If the bag has a problem, it opens the bag instead.
- Nothing is ordered or paid before "Place order".

## Order emails

Each new order sends the customer an email with what they ordered, the total, how
they pay and a link to the order (`src/lib/order-email`). It needs the SMTP settings
above. Imported orders, and orders created with notifications off, send nothing. An
email that fails is logged and never affects the order.

## Search engines and analytics

- `/sitemap.xml` lists every channel's products, categories and collections that can be
  bought from. `robots.txt` points to it, except with `STOREFRONT_NOINDEX=true`.
- Product pages use the search title and description staff set in Saleor, and tell
  search engines the price and stock.
- Google Analytics runs when `GA_MEASUREMENT_ID` is set, after a rebuild. Pages whose
  address lets whoever has it in (sign-in links, team links, orders) don't load it.

## Size guide, and a name and number on one jersey

Both are set in the admin under **Size guide and printing** (`/app/jersey-options`,
full access only). Nothing shows in the store before that.

- **Size guide**: tables in centimetres. One can be the guide for all products, and a
  product can have its own. It shows only when the table has one of the product's sizes.
- **Name and number**: offered on the jerseys marked there, once a price is set (0 is
  free). Names have up to 12 characters and numbers up to 2 digits. Team orders keep
  their own printing charge.
- `POST /store/personalised-items` adds the jersey and sets its price: the size's price
  plus the charge. The print is in the line item's `personalisation` metadata, so it goes
  into the order. Medusa's own cart routes refuse that metadata
  (`src/lib/team-orders/guard.ts`), so nobody gets a print for free.
- Like in a team order, the price of a printed jersey stays as it was when it was added,
  also when a sale starts or ends.
- Staff see the names and numbers on the order's page.

## In-store sales

**In-store sale** in the admin (`/app/in-store-sale`) records what a customer buys at
the counter: tap the sizes, tap how it was paid, record. It works on a phone too.

- The sale is an ordinary order, paid and delivered from the start, and its items leave
  the stock of the shop where it was sold at once.
- **Shop and channel**: a shop is a stock location. Its sales go to the channel that
  sells from the fewest locations, so Pokhara's go to its own channel and Newroad's to
  the website's. The page names both. Limited staff get only the shops of their channels.
- **Price**: the website's price today, which staff can change for the sale. A size
  without a price needs one typed in.
- **Payment**: cash, PhonePay, both together, eSewa or bank. It is only recorded
  ("Cash (SHOP)" on the order): nothing is charged. The website can't use these methods.
- **Stock count too low**: the page asks first. If staff go on, it takes what is free
  and stops there, so items set aside for website orders stay set aside.
- **Sent twice** (a double tap, a slow network), a sale is recorded once.
- **Sales of the day** shows the total per payment method, by the day in Nepal. Undo puts
  back exactly what the sale took, cancels the order and records a refund. The money has
  to be given back by hand. For a return of some items, use the order's page.
- **Scanner**: one that types and presses Enter adds the size with that SKU or barcode.
- Stock imported from Saleor again replaces the counts here, so record real sales only
  after the final import.
- The code is in `apps/backend/src/lib/in-store-sales`, `src/workflows/in-store-sale.ts`
  and `src/modules/shop-payments`.

## Sales reports

**Sales reports** in the admin (`/app/sales-reports`) shows orders, products sold and
the sales amount for a day, week or month, in total and per channel, next to the
periods before it.

- **Periods** follow the time in Nepal. Weeks run from Sunday to Saturday.
- **Orders** count on the day they were placed, paid or not. Cancelled orders and undone
  in-store sales are left out, and their number is shown.
- **Products** are pieces, less returned ones.
- **Amount** is the order total with delivery, less refunds and returned items. A refund
  counts on the day of the order, not on the day the money went back. The page also shows
  how much of the amount is delivery and how much is not paid yet.
- **In-store sales** are shown apart inside their channel, since Newroad's go to the
  website's channel.
- **Imported orders** count on their Saleor date. Their refunds and returns are only
  payment and fulfillment records, so the report takes those off itself.
- **Limited staff** see only their channels, also in the total.
- The code is in `apps/backend/src/lib/sales-report`.

## Team jersey orders

A jersey marked for teams gets an "Order for team" button. The team either fills in
every player (name, number, size, quantity) and checks a preview, or orders by
quantity and fills in the players later. Goalkeeper jerseys can be added to both.

- **Set up first**: in the admin, Team orders > Set up, mark the team and goalkeeper
  jerseys. Nothing shows in the store before that. The smallest order, printing
  charge and team discount are set there too, and are empty at first.
- **By quantity**: the shop opens the order under Team orders, makes a link and
  sends it to the customer. It works for 14 days, or until a new one is made, it is
  turned off or the details are confirmed. Whoever has it can fill in the list; it
  shows no prices or contact details.
- **Confirm details** puts the chosen sizes on the order at the price already agreed
  and reserves their stock. If a size is short, the shop is asked first. An unpaid
  cash order then reads "Not paid" instead of "Authorized": Medusa replaces the
  payment when an order is edited. The amount due stays the same.
- **Ordering by quantity** is offered only when all sizes cost the same. Its stock is
  checked at confirmation, not at checkout. Filled-in orders check stock at once.
- **In the bag**, a team order is changed in its form and removed as a whole. The
  Store API refuses other changes to its lines (`src/lib/team-orders/guard.ts`).
- **In the account**, the signed-in customer who placed the order has a
  "View details" button on the first item of each team. It opens the players,
  the printing status and the design. The links in design emails open it at once
  (`?team=<id>`), after signing in if needed. Names and numbers on single jerseys
  open the same way. The order confirmation page, which works without signing in,
  does not show the teams.
- **Design and messages**: staff send a design (PNG, JPG or WebP) on the team order's
  page. The customer sees it in their order details, and approves it or sends it back
  with a note. Each new design is a new version, and earlier ones stay visible.
  An approval locks the design, the messages and a complete list of players for both
  sides. Staff can reopen it until the jerseys are done; the customer then has to
  approve again. The customer is emailed about designs and messages once SMTP is set
  up, and has to sign in with the order's email. Staff see new answers in the Design
  column of the list; they are not emailed. Pictures have addresses that can't be
  guessed, but whoever has one can open it.
- Limited staff see the team orders of their own channels.
- The code is in `apps/backend/src/lib/team-orders` and `src/modules/team-orders`,
  and in `apps/storefront/src/modules/team`.

## eSewa

1. At checkout the backend signs the ePay v2 form (HMAC-SHA256). Every try gets
   its own transaction, recorded with its cart in `src/modules/esewa-payments`.
2. The browser posts that form to eSewa.
3. eSewa sends the customer back to `/api/esewa/success/<cartId>/<channel>` or
   `/api/esewa/failure/...` on the storefront. What eSewa puts in the address is
   not trusted.
4. The storefront calls `POST /store/carts/:id/esewa`. The backend asks eSewa's
   status API and places the order only when eSewa reports `COMPLETE`.

**One payment pays for one cart.** The backend decides which cart a payment
belongs to and ignores what a client sends, so a payment can't be used twice.

**A payment is never lost.** eSewa sends no webhook. The worker runs
`reconcile-esewa-payments` every 5 minutes and asks eSewa about every payment that
can still change, also when the customer closed the tab, changed the bag or chose
another method. It places the orders that were paid. Checkout asks too, before it
starts another payment, so a customer isn't charged twice.

**Staff see what doesn't match** under **eSewa payments** in the admin
(`/app/esewa-payments`, full access only), and get a notification:

| Case | What happens |
| --- | --- |
| Paid, but the order can't be placed (sold out) | Tried again every 5 minutes; staff can send the money back |
| Paid less than the bag costs now | No order |
| Paid more than the order costs | Order placed, the rest is to be sent back |
| Order was paid another way as well | Staff send one back |
| Refund made in Medusa | To be sent back in eSewa's merchant portal |

eSewa has no refund API, so a refund in Medusa is only a record. The list keeps it
until eSewa reports the refund or someone marks it as done. An order's page shows
its eSewa code and open refunds too.

**Other clients**, such as the mobile apps, create the payment session, post
`session.data.form_fields` to `session.data.form_url` in a web view, and stop at the
return address. Then they call `POST /store/carts/:id/esewa`. For `ordered`, complete
the cart to get the order. `none` is not paid, `unknown` means eSewa didn't answer,
`short` and `failed` are paid without an order.

### Test and live

`ESEWA_ENVIRONMENT=test` uses eSewa's public UAT merchant (`EPAYTEST`). The test
wallets are `9806800001` to `9806800005`, password `Nepal@123` and token `123456`.
The **Connection** box on the eSewa payments page shows the mode and whether the
server reaches eSewa.

To go live:

1. Set `ESEWA_ENVIRONMENT=live`, `ESEWA_PRODUCT_CODE` and `ESEWA_SECRET_KEY` in
   Dokploy, the key in single quotes, and deploy. The backend doesn't start in live
   mode without both.
2. Check that Connection says "Live, with real money" and that eSewa answers.
3. Place one small real order and check that it shows as paid in the admin and in
   eSewa's merchant portal, for the same amount.
4. Refund it in Medusa and in the portal. It leaves the list by itself within an
   hour or so.

To go back, set `ESEWA_ENVIRONMENT=test`. That stops eSewa for customers, and live
payments are not checked until it is live again.

## Saleor migration

A temporary page in the admin, **Move from Saleor** (`/app/saleor-migration`),
copies the live shop into Medusa. Connect it to the Saleor database, check what
it found, save the settings, then run the steps one by one or all together.

- **Saleor is only read.** Every query runs in a read-only transaction. A
  Postgres user with only `SELECT` rights is still the better choice.
- **The credentials stay in the backend's memory.** They are never stored,
  logged or sent back to the browser. A restart or deploy forgets them.
- **Every step can run again.** `saleor_migration_entry` records which Medusa
  item each Saleor item became, with a fingerprint of what was written.
  Unchanged items are skipped and changed ones are updated in place. If that
  record is missing, items are matched by Saleor id, then by handle, SKU or
  email. A changed item overwrites edits made to it in Medusa.
- **Never run Stock once Medusa sells.** It sets stock to what Saleor has, without
  the new sales.
- A deploy during a run stops it. Run the step again to finish.

| Saleor | Medusa |
| --- | --- |
| Product in several collections | In the smallest one, plus a `collection:<handle>` tag for each |
| SKU `arg full 1` | `ARG-FULL-1`; the old one is in the variant's `saleor_sku` metadata |
| Stock on hand less allocated | Stock at the location chosen for the warehouse |
| Open order | Its items also reserved there, with the stock for them on top, so staff can fulfill it and the shop can still sell the same number |
| Price of 0 | No price, so the size can't be bought |
| Channels with different prices in one region | The default channel's price, with a warning |
| Product deleted since the last run | Draft |
| Order number and date | Kept. New Medusa orders start 1000 higher |
| Photo of an ordered product | The product's main photo today, set again on each run of Orders |
| Open order | Status pending, with the Saleor status in its metadata |
| Payment, refund | A captured payment and its refunds, on a provider named after the method: "Cash (SALEOR)", "Phonepay (SALEOR)" and so on |
| How a payment recorded by hand was paid | Read from the order's "Payment Method", or else from the reference staff typed, such as `phonepay+cash`. "Not recorded" when neither says |
| Attributes shown to customers | The product's `saleor_attributes` metadata |
| Fulfillment | Shipped, with its tracking number. Delivered when the order was collected at a store, since Saleor doesn't record delivery |
| Returned items | A fulfillment marked "returned" in "Saleor history"; there is no Medusa return |

Payments and fulfillments are written straight to the database, so no payment
provider is contacted, no email is sent and what the shop can sell stays the same. An order that
got its own payment or fulfillment in Medusa keeps those, with a warning.
Refunding an imported payment in Medusa only records it: send the money back
yourself.

**Everything else** copies every remaining Saleor table, row by row, into
`saleor_archive_record`: order timelines and staff notes, payment attempts,
invoices, drafts, vouchers, gift cards, attributes, staff groups. Order and
customer pages show their part under "Saleor history"; people with full access
can search all of it at **Saleor archive** (`/app/saleor-archive`). Rows deleted
in Saleor later stay in the archive.

Never copied: passwords, tokens, API keys, plugin settings, and technical or
open-cart tables. The list is in `src/lib/saleor-archive/clean.ts`.

Only in the archive, so they don't work in Medusa: staff accounts, vouchers,
gift cards and sale prices.

Without S3, copied images go on the server's disk, and the step stops when less
than 3 GB is free. After S3 is set up, running Images again copies them there.

**Passwords.** `apps/backend/src/modules/emailpass-legacy` replaces Medusa's
email sign-in with one that also accepts Saleor's password hashes. The first
sign-in saves a Medusa hash instead. Keep it for as long as customers with an
old hash may come back.

**Removing the page after go-live.** Delete these, and the
`./src/modules/saleor-migration` line in `medusa-config.ts`:

- `apps/backend/src/admin/routes/saleor-migration`
- `apps/backend/src/api/admin/saleor-migration`
- `apps/backend/src/lib/saleor-migration`
- `apps/backend/src/modules/saleor-migration`
- `apps/backend/integration-tests/http/saleor-*`

Keep `src/modules/saleor-payments`, which imported payments belong to, and the
archive: `src/modules/saleor-archive`, `src/lib/saleor-archive`,
`src/api/admin/{saleor-archive,orders,customers}`,
`src/admin/routes/saleor-archive`, `src/admin/lib/saleor-history.tsx` and the
`saleor-*` widgets. `emailpass-legacy` does not depend on the page either. Then
drop the two tables:
`DROP TABLE saleor_migration_entry, saleor_migration_state;`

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

### Production beside beta

Production is a second Compose service from the same repository, with its own database.

- Give it its own `BACKEND_IMAGE`, secrets and publishable key, and turn automatic
  deploys off, so that merges to `main` only reach beta.
- Choose `BACKEND_URL` for good before the first import: without S3, the address of
  every product photo starts with it. `api.jerseypasalnepal.com` belongs to Saleor.
- Keep `STOREFRONT_NOINDEX=true` until go-live. At go-live, change `STOREFRONT_URL`
  and `STOREFRONT_NOINDEX`, add the domain and deploy.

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

Run the backend's unit tests with `cd apps/backend && pnpm test:unit`. The
integration tests cover eSewa payments (with a stand-in for eSewa), email sign-in, order emails, staff access, stock by channel and the Saleor import, which runs against a
sample Saleor database. They need Postgres and create their own databases:

```bash
DB_HOST=localhost DB_USERNAME=postgres DB_PASSWORD=<password> pnpm test:integration:http
```
