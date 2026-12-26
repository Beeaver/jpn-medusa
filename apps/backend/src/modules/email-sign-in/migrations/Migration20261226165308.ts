import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226165308 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "email_sign_in_request" ("id" text not null, "email" text not null, "code_hash" text not null, "link_hash" text not null, "next" text not null, "attempts" integer not null default 0, "expires_at" timestamptz not null, "used_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "email_sign_in_request_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_email_sign_in_request_deleted_at" ON "email_sign_in_request" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_email_sign_in_request_email_created_at" ON "email_sign_in_request" ("email", "created_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_email_sign_in_request_created_at" ON "email_sign_in_request" ("created_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "email_sign_in_request" cascade;`);
  }

}
