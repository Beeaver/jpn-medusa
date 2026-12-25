import { model } from "@medusajs/framework/utils"

/** One row of a Saleor table, as it was. Passwords and keys are left out. */
export const SaleorArchiveRecord = model
  .define("saleor_archive_record", {
    id: model.id({ prefix: "sarc" }).primaryKey(),
    /** Saleor's name of the table, such as order_orderevent. */
    table: model.text(),
    row_id: model.text(),
    data: model.json(),
  })
  .indexes([{ on: ["table", "row_id"], unique: true }])
