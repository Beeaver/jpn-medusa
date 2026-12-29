import { pbkdf2Sync } from "crypto"
import { createServer, Server } from "http"
import { Client } from "@medusajs/framework/pg"

/** The parts of Saleor 3.20's schema that the import reads. */
const SCHEMA = `
CREATE TABLE channel_channel (id serial PRIMARY KEY, name text, slug text UNIQUE, is_active boolean, currency_code varchar(3), default_country varchar(2));
CREATE TABLE account_address (id serial PRIMARY KEY, first_name text DEFAULT '', last_name text DEFAULT '', company_name text DEFAULT '', street_address_1 text DEFAULT '', street_address_2 text DEFAULT '', city text DEFAULT '', city_area text DEFAULT '', postal_code text DEFAULT '', country varchar(2), country_area text DEFAULT '', phone text DEFAULT '');
CREATE TABLE warehouse_warehouse (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, slug text, address_id int);
CREATE TABLE warehouse_channelwarehouse (id serial PRIMARY KEY, channel_id int, warehouse_id uuid);
CREATE TABLE warehouse_allocation (id serial PRIMARY KEY, order_line_id uuid, stock_id int, quantity_allocated int DEFAULT 0);
CREATE TABLE warehouse_stock (id serial PRIMARY KEY, warehouse_id uuid, product_variant_id int, quantity int, quantity_allocated int DEFAULT 0);
CREATE TABLE product_category (id serial PRIMARY KEY, name text, slug text, description jsonb, parent_id int, lft int, rght int, tree_id int, level int, seo_title text, seo_description text);
CREATE TABLE product_collection (id serial PRIMARY KEY, name text, slug text, seo_title text, seo_description text);
CREATE TABLE product_collectionchannellisting (id serial PRIMARY KEY, collection_id int, channel_id int, is_published boolean, published_at timestamptz);
CREATE TABLE product_collectionproduct (id serial PRIMARY KEY, collection_id int, product_id int, sort_order int);
CREATE TABLE product_producttype (id serial PRIMARY KEY, name text);
CREATE TABLE product_product (id serial PRIMARY KEY, name text, slug text, description jsonb, product_type_id int, category_id int, seo_title text, seo_description text, weight double precision, updated_at timestamptz DEFAULT now());
CREATE TABLE product_productchannellisting (id serial PRIMARY KEY, product_id int, channel_id int, is_published boolean, published_at timestamptz, available_for_purchase_at timestamptz);
CREATE TABLE product_productvariant (id serial PRIMARY KEY, product_id int, name text, sku text, track_inventory boolean DEFAULT true, weight double precision, sort_order int);
CREATE TABLE product_productvariantchannellisting (id serial PRIMARY KEY, variant_id int, channel_id int, price_amount numeric(12,3), discounted_price_amount numeric(12,3));
CREATE TABLE product_productmedia (id serial PRIMARY KEY, product_id int, image text, type text DEFAULT 'IMAGE', sort_order int, to_remove boolean DEFAULT false);
CREATE TABLE account_user (id serial PRIMARY KEY, email text, first_name text DEFAULT '', last_name text DEFAULT '', password text, is_staff boolean DEFAULT false, is_active boolean DEFAULT true, is_confirmed boolean DEFAULT true, date_joined timestamptz DEFAULT now(), default_shipping_address_id int, default_billing_address_id int);
CREATE TABLE account_user_addresses (id serial PRIMARY KEY, user_id int, address_id int);
CREATE TABLE account_group (id serial PRIMARY KEY, name text, restricted_access_to_channels boolean);
CREATE TABLE account_group_channels (id serial PRIMARY KEY, group_id int, channel_id int);
CREATE TABLE account_user_groups (id serial PRIMARY KEY, user_id int, group_id int);
CREATE TABLE order_order (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number int UNIQUE, status text, charge_status text, created_at timestamptz, channel_id int, user_id int, user_email text, currency varchar(3) DEFAULT 'NPR', total_gross_amount numeric(12,3), total_charged_amount numeric(12,3) DEFAULT 0, shipping_price_gross_amount numeric(12,3) DEFAULT 0, shipping_method_name text, collection_point_name text, collection_point_id uuid, metadata jsonb DEFAULT '{}', customer_note text DEFAULT '', shipping_address_id int, billing_address_id int);
CREATE TABLE order_orderline (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz DEFAULT now(), order_id uuid, variant_id int, product_name text, variant_name text, product_sku text, quantity int, quantity_fulfilled int DEFAULT 0, unit_price_gross_amount numeric(12,3));
CREATE TABLE order_fulfillment (id serial PRIMARY KEY, fulfillment_order int, order_id uuid, status text, tracking_number text DEFAULT '', created_at timestamptz DEFAULT now());
CREATE TABLE order_fulfillmentline (id serial PRIMARY KEY, order_line_id uuid, quantity int, fulfillment_id int, stock_id int);
CREATE TABLE payment_payment (id serial PRIMARY KEY, order_id uuid, gateway text, is_active boolean DEFAULT true, charge_status text, captured_amount numeric(12,3) DEFAULT 0, psp_reference text, payment_method_type text DEFAULT '', metadata jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
CREATE TABLE payment_transaction (id serial PRIMARY KEY, payment_id int, kind text, is_success boolean, amount numeric(12,3), token text DEFAULT '', created_at timestamptz DEFAULT now());
CREATE TABLE payment_transactionitem (id serial PRIMARY KEY, order_id uuid, name text, app_identifier text, psp_reference text, charged_value numeric(12,3) DEFAULT 0, refunded_value numeric(12,3) DEFAULT 0, metadata jsonb DEFAULT '{}', created_at timestamptz DEFAULT now(), modified_at timestamptz DEFAULT now());
CREATE TABLE order_orderevent (id serial PRIMARY KEY, date timestamptz DEFAULT now(), type text, parameters jsonb, order_id uuid, user_id int);
CREATE TABLE attribute_attribute (id serial PRIMARY KEY, name text, slug text, visible_in_storefront boolean);
CREATE TABLE attribute_attributevalue (id serial PRIMARY KEY, name text, attribute_id int);
CREATE TABLE attribute_assignedproductattribute (id serial PRIMARY KEY, product_id int, assignment_id int);
CREATE TABLE attribute_assignedproductattributevalue (id serial PRIMARY KEY, sort_order int, assignment_id int, value_id int);
CREATE TABLE plugins_pluginconfiguration (id serial PRIMARY KEY, identifier text, name text, active boolean, channel_id int, configuration jsonb);
CREATE TABLE app_app (id serial PRIMARY KEY, name text, is_active boolean, private_metadata jsonb, metadata jsonb);
CREATE TABLE app_apptoken (id serial PRIMARY KEY, auth_token text);
CREATE TABLE discount_translation (voucher text, language text, name text, PRIMARY KEY (voucher, language));
CREATE TABLE site_note (body text);
`

export const djangoHash = (password: string, salt = "abcDEF123") =>
  `pbkdf2_sha256$1000$${salt}$${pbkdf2Sync(password, salt, 1000, 32, "sha256").toString("base64")}`

const text = (value: string) =>
  JSON.stringify({ blocks: [{ type: "paragraph", data: { text: value } }] })

/** A small store with the awkward cases seen, or possible, in Saleor data. */
const DATA = `
INSERT INTO channel_channel (name, slug, is_active, currency_code, default_country) VALUES
  ('Main', 'main', true, 'NPR', 'NP'), ('Pokhara', 'pokhara', true, 'NPR', 'NP'), ('Old', 'old', false, 'USD', 'US');
INSERT INTO account_address (first_name, last_name, street_address_1, city, country, phone) VALUES
  ('', '', 'Newroad', 'KATHMANDU', 'NP', ''), ('', '', 'Gairapatan', 'POKHARA', 'NP', ''),
  ('Sita', 'Rai', 'Lakeside 6', 'Pokhara', 'NP', '+9779800000001'), ('Sita', 'Rai', 'Patan 3', 'Lalitpur', 'NP', '+9779800000001');
INSERT INTO warehouse_warehouse (id, name, slug, address_id) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Kathmandu store', 'ktm', 1),
  ('00000000-0000-0000-0000-000000000002', 'Pokhara store', 'pkr', 2),
  ('00000000-0000-0000-0000-000000000003', 'Godown', 'godown', 1);
INSERT INTO warehouse_channelwarehouse (channel_id, warehouse_id) VALUES
  (1, '00000000-0000-0000-0000-000000000001'), (1, '00000000-0000-0000-0000-000000000003'), (2, '00000000-0000-0000-0000-000000000002');
INSERT INTO product_category (name, slug, description, parent_id, lft, rght, tree_id, level) VALUES
  ('Jerseys', 'jerseys', '${text("All <b>jerseys</b>")}', NULL, 1, 4, 1, 0), ('Club', 'club', NULL, 1, 2, 3, 1, 1), ('Boots', 'boots', NULL, NULL, 1, 2, 2, 0);
INSERT INTO product_collection (name, slug) VALUES ('New arrivals', 'new-arrivals'), ('Player grade', 'player-grade-jersey'), ('Hidden', 'hidden');
INSERT INTO product_collectionchannellisting (collection_id, channel_id, is_published) VALUES (1, 1, true), (2, 1, true), (3, 1, false);
INSERT INTO product_producttype (name) VALUES ('Regular Product'), ('Add on');
INSERT INTO product_product (name, slug, description, product_type_id, category_id, seo_title, weight) VALUES
  ('Argentina Home 26', 'argentina-home-26', '${text("Home&nbsp;kit<br>2026")}', 1, 2, 'Argentina jersey', 250),
  ('Predator Boots', 'predator-boots', NULL, 1, 3, NULL, NULL),
  ('Draft Mug', 'draft-mug', NULL, 1, NULL, NULL, NULL),
  ('Name Print', 'name-print', NULL, 2, NULL, NULL, NULL);
INSERT INTO product_collectionproduct (collection_id, product_id) VALUES (1, 1), (2, 1), (1, 2), (3, 2);
INSERT INTO product_productchannellisting (product_id, channel_id, is_published, available_for_purchase_at) VALUES
  (1, 1, true, '2025-01-01'), (1, 2, true, '2025-01-01'), (2, 1, true, '2025-01-01'), (3, 1, false, NULL), (4, 1, true, '2025-01-01');
INSERT INTO product_productvariant (product_id, name, sku, track_inventory, sort_order) VALUES
  (1, 'S', 'arg full 1', true, 0), (1, 'M', 'arg full 2', true, 1), (1, 'M', 'ARG  FULL 1', true, 2),
  (2, '41', 'pred-41', true, NULL), (2, '42', NULL, true, NULL), (3, '', 'mug', true, NULL), (4, 'Print', 'print', false, NULL);
INSERT INTO product_productvariantchannellisting (variant_id, channel_id, price_amount, discounted_price_amount) VALUES
  (1, 1, 1500, 1500), (2, 1, 1500, 1300), (3, 1, 1500, 1500), (1, 2, 1600, 1600), (2, 2, 1500, 1500), (3, 2, 1500, 1500),
  (4, 1, 5500, 5500), (5, 1, 5500, 5500), (6, 1, 400, 400), (7, 1, 200, 200);
INSERT INTO product_productmedia (product_id, image, sort_order) VALUES
  (1, 'products/arg front.png', 0), (1, 'products/arg-back.png', 1), (2, 'products/pred.png', 0);
INSERT INTO warehouse_stock (warehouse_id, product_variant_id, quantity, quantity_allocated) VALUES
  ('00000000-0000-0000-0000-000000000001', 1, 10, 3), ('00000000-0000-0000-0000-000000000003', 1, 5, 0),
  ('00000000-0000-0000-0000-000000000002', 1, 4, 0), ('00000000-0000-0000-0000-000000000001', 4, 2, 5);
-- Order 5002, a pickup order still open, waits in Pokhara.
INSERT INTO warehouse_stock (warehouse_id, product_variant_id, quantity, quantity_allocated) VALUES ('00000000-0000-0000-0000-000000000002', 2, 3, 1);
INSERT INTO warehouse_allocation (order_line_id, stock_id, quantity_allocated) VALUES ('20000000-0000-0000-0000-000000000002', 5, 1);
INSERT INTO account_user (email, first_name, last_name, password, is_staff, is_active, is_confirmed, default_shipping_address_id) VALUES
  ('Sita@Example.com', 'Sita', 'Rai', '${djangoHash("old-password")}', false, true, true, 3),
  ('reset@example.com', 'Ram', '', '!unusable', false, true, true, NULL),
  ('off@example.com', 'Off', '', '${djangoHash("old-password")}', false, false, true, NULL),
  ('staff@example.com', 'Staff', '', '${djangoHash("old-password")}', true, true, true, NULL),
  ('claimed@example.com', 'Claimed', '', '${djangoHash("owner-password")}', false, true, true, NULL);
INSERT INTO account_user_addresses (user_id, address_id) VALUES (1, 3), (1, 4);
INSERT INTO account_group (name, restricted_access_to_channels) VALUES ('Pokhara staff', true), ('Admins', false);
INSERT INTO account_group_channels (group_id, channel_id) VALUES (1, 2);
INSERT INTO account_user_groups (user_id, group_id) VALUES (4, 1);
INSERT INTO order_order (id, number, status, charge_status, created_at, channel_id, user_id, user_email, total_gross_amount, total_charged_amount, shipping_price_gross_amount, shipping_method_name, shipping_address_id, billing_address_id) VALUES
  ('10000000-0000-0000-0000-000000000001', 5001, 'fulfilled', 'full', now() - interval '30 days', 1, 1, 'sita@example.com', 3150, 3150, 150, 'Inside Valley', 3, 3),
  ('10000000-0000-0000-0000-000000000002', 5002, 'unfulfilled', 'none', now() - interval '2 days', 2, 1, 'sita@example.com', 1400, 0, 0, NULL, 3, 3),
  ('10000000-0000-0000-0000-000000000003', 5003, 'canceled', 'none', now() - interval '5 days', 1, NULL, 'guest@example.com', 1750, 0, 200, 'Outside Valley', 4, 4),
  ('10000000-0000-0000-0000-000000000004', 4000, 'fulfilled', 'full', now() - interval '3 years', 1, 1, 'sita@example.com', 100, 100, 0, NULL, NULL, NULL),
  ('10000000-0000-0000-0000-000000000006', 5005, 'partially_returned', 'partial', now() - interval '3 days', 2, 1, 'sita@example.com', 3000, 1000, 0, 'On Site', 3, 3),
  ('10000000-0000-0000-0000-000000000005', 5004, 'draft', 'none', now(), 1, 1, 'sita@example.com', 100, 0, 0, NULL, NULL, NULL);
INSERT INTO order_orderline (id, order_id, variant_id, product_name, variant_name, product_sku, quantity, quantity_fulfilled, unit_price_gross_amount) VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, 'Argentina Home 26', 'S', 'arg full 1', 2, 2, 1500),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 2, 'Argentina Home 26', 'M', 'arg full 2', 1, 0, 1500),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', NULL, 'Deleted jersey', 'L', 'gone', 1, 0, 1500),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006', 1, 'Argentina Home 26', 'S', 'arg full 1', 2, 2, 1500);
UPDATE order_order SET metadata = '{"esewa_ref": "000AWE"}' WHERE number = 5001;
INSERT INTO order_fulfillment (fulfillment_order, order_id, status, tracking_number, created_at) VALUES
  (1, '10000000-0000-0000-0000-000000000001', 'fulfilled', 'TRK-1', now() - interval '29 days'),
  (1, '10000000-0000-0000-0000-000000000003', 'canceled', '', now() - interval '5 days'),
  (1, '10000000-0000-0000-0000-000000000006', 'fulfilled', '', now() - interval '3 days'),
  (2, '10000000-0000-0000-0000-000000000006', 'returned', '', now() - interval '1 day'),
  (1, '10000000-0000-0000-0000-000000000002', 'waiting_for_approval', '', now());
INSERT INTO order_fulfillmentline (order_line_id, quantity, fulfillment_id, stock_id) VALUES
  ('20000000-0000-0000-0000-000000000001', 2, 1, 1), ('20000000-0000-0000-0000-000000000003', 1, 2, NULL),
  ('20000000-0000-0000-0000-000000000006', 1, 3, 3), ('20000000-0000-0000-0000-000000000006', 1, 4, 3),
  ('20000000-0000-0000-0000-000000000002', 1, 5, NULL);
INSERT INTO payment_payment (order_id, gateway, is_active, charge_status, captured_amount, psp_reference, created_at) VALUES
  ('10000000-0000-0000-0000-000000000001', 'mirumee.payments.dummy', false, 'not-charged', 0, NULL, now() - interval '30 days'),
  ('10000000-0000-0000-0000-000000000001', 'manual', true, 'fully-charged', 3150, 'ESW-77', now() - interval '30 days'),
  ('10000000-0000-0000-0000-000000000003', 'mirumee.payments.dummy', false, 'fully-refunded', 0, NULL, now() - interval '5 days');
INSERT INTO payment_transaction (payment_id, kind, is_success, amount, token) VALUES
  (2, 'external', true, 3150, ''), (3, 'capture', true, 1750, 'tok-3'), (3, 'refund', true, 1750, 'tok-3'), (3, 'refund', false, 1750, 'tok-3');
INSERT INTO payment_transactionitem (order_id, name, psp_reference, charged_value, refunded_value) VALUES
  ('10000000-0000-0000-0000-000000000006', 'Cash', 'counter-9', 1000, 500);
UPDATE payment_payment SET metadata = '{"note": "paid at 5", "secret_key": "LEAK-1", "deep": [{"api_key": "LEAK-2", "bank": "NIC"}]}' WHERE id = 2;
INSERT INTO order_orderevent (type, parameters, order_id, user_id) VALUES
  ('placed', '{}', '10000000-0000-0000-0000-000000000001', 1),
  ('note_added', '{"message": "Call before delivery"}', '10000000-0000-0000-0000-000000000001', 4);
INSERT INTO attribute_attribute (name, slug, visible_in_storefront) VALUES ('Team', 'team', true), ('Supplier', 'supplier', false);
INSERT INTO attribute_attributevalue (name, attribute_id) VALUES ('Argentina', 1), ('Messi', 1), ('Factory 7', 2);
INSERT INTO attribute_assignedproductattribute (product_id, assignment_id) VALUES (1, 1), (1, 2);
INSERT INTO attribute_assignedproductattributevalue (sort_order, assignment_id, value_id) VALUES (0, 1, 1), (1, 1, 2), (0, 2, 3);
INSERT INTO plugins_pluginconfiguration (identifier, name, active, channel_id, configuration) VALUES
  ('mirumee.payments.dummy', 'Dummy', true, 1, '[{"name": "Store", "value": "LEAK-3"}]');
INSERT INTO app_app (name, is_active, private_metadata, metadata) VALUES ('eSewa', true, '{"merchant": "LEAK-4"}', '{}');
INSERT INTO app_apptoken (auth_token) VALUES ('LEAK-5');
INSERT INTO discount_translation VALUES ('DASHAIN', 'en', 'Dashain'), ('DASHAIN', 'ne', 'दशैं');
INSERT INTO site_note VALUES ('kept');
`

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const server = () => ({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME || "postgres",
  password: process.env.DB_PASSWORD || "",
})

export class SaleorFixture {
  readonly database = `saleor-fixture-${process.pid}`
  private images!: Server
  private client!: Client

  async start(): Promise<void> {
    const admin = new Client({ ...server(), database: "postgres" })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS "${this.database}"`)
    await admin.query(`CREATE DATABASE "${this.database}"`)
    await admin.end()
    this.client = new Client({ ...server(), database: this.database })
    await this.client.connect()
    await this.client.query(SCHEMA)
    await this.client.query(DATA)

    this.images = createServer((req, res) => {
      if (req.url?.startsWith("/media/products/")) {
        res.setHeader("content-type", "image/png").end(PNG)
      } else {
        res.writeHead(404).end()
      }
    })
    await new Promise<void>((done) => this.images.listen(0, "127.0.0.1", done))
  }

  get mediaBaseUrl(): string {
    return `http://127.0.0.1:${(this.images.address() as any).port}/media`
  }

  get credentials() {
    return { ...server(), password: server().password || "none", database: this.database, ssl: "off" }
  }

  async query(sql: string): Promise<any[]> {
    return (await this.client.query(sql)).rows
  }

  /** Changes whenever anything in the Saleor database does. */
  async checksum(): Promise<string> {
    const tables = await this.query(
      `SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`
    )
    const sums = await Promise.all(
      tables.map(({ t }) =>
        this.query(`SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS s FROM "${t}" x`)
      )
    )
    return sums.map(([row]) => row.s).join()
  }

  async stop(): Promise<void> {
    this.images.closeAllConnections()
    this.images.close()
    await this.client.end()
    const admin = new Client({ ...server(), database: "postgres" })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS "${this.database}" WITH (FORCE)`)
    await admin.end()
  }
}
