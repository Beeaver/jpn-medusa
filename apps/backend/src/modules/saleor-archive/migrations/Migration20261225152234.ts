import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261225152234 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "saleor_archive_record" drop constraint if exists "saleor_archive_record_table_row_id_unique";`);
    this.addSql(`create table if not exists "saleor_archive_record" ("id" text not null, "table" text not null, "row_id" text not null, "data" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "saleor_archive_record_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saleor_archive_record_deleted_at" ON "saleor_archive_record" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_saleor_archive_record_table_row_id_unique" ON "saleor_archive_record" ("table", "row_id") WHERE deleted_at IS NULL;`);
    // Not in the model, which can't describe an index on a value inside JSON.
    for (const key of ["order_id", "payment_id", "transaction_id", "user_id"]) {
      this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_saleor_archive_record_${key}" ON "saleor_archive_record" ("table", (data->>'${key}')) WHERE data->>'${key}' IS NOT NULL;`);
    }
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "saleor_archive_record" cascade;`);
  }

}
