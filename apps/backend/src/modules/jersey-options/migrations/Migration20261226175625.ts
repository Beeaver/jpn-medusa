import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226175625 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "jersey_product" drop constraint if exists "jersey_product_product_id_unique";`);
    this.addSql(`create table if not exists "jersey_product" ("id" text not null, "product_id" text not null, "personalise" boolean not null default false, "size_guide_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "jersey_product_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_jersey_product_product_id_unique" ON "jersey_product" ("product_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_jersey_product_deleted_at" ON "jersey_product" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "jersey_settings" ("id" text not null, "print_charge" integer null, "print_note" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "jersey_settings_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_jersey_settings_deleted_at" ON "jersey_settings" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "size_guide" ("id" text not null, "name" text not null, "measurements" jsonb not null, "rows" jsonb not null, "note" text null, "is_default" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "size_guide_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_size_guide_deleted_at" ON "size_guide" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "jersey_product" cascade;`);

    this.addSql(`drop table if exists "jersey_settings" cascade;`);

    this.addSql(`drop table if exists "size_guide" cascade;`);
  }

}
