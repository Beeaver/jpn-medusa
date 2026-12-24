import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261224075019 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "saleor_migration_entry" drop constraint if exists "saleor_migration_entry_kind_saleor_id_unique";`);
    this.addSql(`create table if not exists "saleor_migration_entry" ("id" text not null, "kind" text not null, "saleor_id" text not null, "medusa_id" text not null, "hash" text null, "data" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "saleor_migration_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saleor_migration_entry_deleted_at" ON "saleor_migration_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_saleor_migration_entry_kind_saleor_id_unique" ON "saleor_migration_entry" ("kind", "saleor_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "saleor_migration_state" ("id" text not null, "value" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "saleor_migration_state_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saleor_migration_state_deleted_at" ON "saleor_migration_state" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "saleor_migration_entry" cascade;`);

    this.addSql(`drop table if exists "saleor_migration_state" cascade;`);
  }

}
