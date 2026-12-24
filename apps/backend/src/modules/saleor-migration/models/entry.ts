import { model } from "@medusajs/framework/utils"

/** One record per item brought over, so a repeat run never creates it twice. */
export const SaleorMigrationEntry = model
  .define("saleor_migration_entry", {
    id: model.id({ prefix: "smig" }).primaryKey(),
    kind: model.text(),
    saleor_id: model.text(),
    medusa_id: model.text(),
    /** Fingerprint of what was written; an unchanged item is skipped. */
    hash: model.text().nullable(),
    data: model.json().nullable(),
  })
  .indexes([{ on: ["kind", "saleor_id"], unique: true }])
