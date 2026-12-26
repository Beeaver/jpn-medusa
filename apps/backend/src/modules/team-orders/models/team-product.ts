import { model } from "@medusajs/framework/utils"
import { JERSEY_ROLES } from "../../../lib/team-orders/rules"

/**
 * Products that can be ordered for a team. A table of its own rather than
 * product metadata, which another import from Saleor would overwrite.
 */
const TeamProduct = model.define("team_product", {
  id: model.id({ prefix: "teamprod" }).primaryKey(),
  product_id: model.text().unique(),
  role: model.enum([...JERSEY_ROLES]),
})

export default TeamProduct
