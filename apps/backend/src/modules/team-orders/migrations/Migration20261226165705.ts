import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226165705 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "team_product" drop constraint if exists "team_product_product_id_unique";`);
    this.addSql(`alter table if exists "team_order" drop constraint if exists "team_order_link_token_unique";`);
    this.addSql(`create table if not exists "team_order" ("id" text not null, "cart_id" text not null, "team_name" text not null, "status" text check ("status" in ('collecting', 'submitted', 'ready', 'printing', 'done')) not null, "sizes_on_order" boolean not null, "jerseys" jsonb not null, "players" jsonb not null, "revision" integer not null default 1, "link_token" text null, "link_expires_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_order_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_team_order_link_token_unique" ON "team_order" ("link_token") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_order_deleted_at" ON "team_order" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_order_cart_id" ON "team_order" ("cart_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "team_product" ("id" text not null, "product_id" text not null, "role" text check ("role" in ('player', 'goalkeeper')) not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_product_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_team_product_product_id_unique" ON "team_product" ("product_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_product_deleted_at" ON "team_product" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "team_settings" ("id" text not null, "min_quantity" integer null, "printing_charge" integer null, "discount_percent" integer null, "discount_from" integer null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_settings_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_settings_deleted_at" ON "team_settings" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "team_order" cascade;`);

    this.addSql(`drop table if exists "team_product" cascade;`);

    this.addSql(`drop table if exists "team_settings" cascade;`);
  }

}
