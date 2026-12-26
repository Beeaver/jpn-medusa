import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPricing, listTeamProducts } from "../../../lib/team-orders/store"

/** Which products can be ordered for a team, and on what terms. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const [products, pricing] = await Promise.all([
    listTeamProducts(req.scope),
    getPricing(req.scope),
  ])
  res.json({ products: Object.fromEntries(products), pricing })
}
