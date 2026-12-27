import { model } from "@medusajs/framework/utils"

/**
 * What a product offers. A table of its own rather than product metadata,
 * which another import from Saleor would overwrite.
 */
const JerseyProduct = model.define("jersey_product", {
  id: model.id({ prefix: "jerseyprod" }).primaryKey(),
  product_id: model.text().unique(),
  /** It can be bought with a name and number. */
  personalise: model.boolean().default(false),
  size_guide_id: model.text().nullable(),
})

export default JerseyProduct
