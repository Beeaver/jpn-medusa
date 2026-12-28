import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261228152321 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "esewa_transaction" ("id" text not null, "cart_id" text null, "order_id" text null, "total_amount" text not null, "environment" text not null, "product_code" text not null, "status" text null, "ref_id" text null, "checked_at" timestamptz null, "next_check_at" timestamptz null, "problem" text null, "problem_detail" text null, "refund_due" text not null default '0', "resolved_at" timestamptz null, "resolved_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "esewa_transaction_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_esewa_transaction_deleted_at" ON "esewa_transaction" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_esewa_transaction_cart_id" ON "esewa_transaction" ("cart_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_esewa_transaction_order_id" ON "esewa_transaction" ("order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_esewa_transaction_next_check_at" ON "esewa_transaction" ("next_check_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "esewa_transaction" cascade;`);
  }

}
