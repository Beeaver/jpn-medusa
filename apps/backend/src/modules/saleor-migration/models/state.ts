import { model } from "@medusajs/framework/utils"

/** Settings, the last check of Saleor, and the last result of each step. */
export const SaleorMigrationState = model.define("saleor_migration_state", {
  id: model.text().primaryKey(),
  value: model.json(),
})
