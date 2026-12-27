import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226175146 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "team_order_entry" ("id" text not null, "team_order_id" text not null, "author" text check ("author" in ('shop', 'customer')) not null, "staff_name" text null, "kind" text check ("kind" in ('message', 'design', 'changes', 'approval', 'reopened')) not null, "text" text null, "images" jsonb null, "version" integer null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_order_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_order_entry_deleted_at" ON "team_order_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_order_entry_team_order_id_created_at" ON "team_order_entry" ("team_order_id", "created_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "team_order" add column if not exists "approved_version" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "team_order_entry" cascade;`);

    this.addSql(`alter table if exists "team_order" drop column if exists "approved_version";`);
  }

}
