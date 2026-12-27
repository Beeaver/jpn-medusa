import { model } from "@medusajs/framework/utils"

/** Measurements in centimetres for a kind of product, such as adult jerseys. */
const SizeGuide = model.define("size_guide", {
  id: model.id({ prefix: "sizeguide" }).primaryKey(),
  name: model.text(),
  /** Measurement[]: the columns. */
  measurements: model.json(),
  /** SizeRow[]: one per size. */
  rows: model.json(),
  note: model.text().nullable(),
  /** For products that have no guide of their own. At most one. */
  is_default: model.boolean().default(false),
})

export default SizeGuide
