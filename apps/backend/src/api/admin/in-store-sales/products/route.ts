import { MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { searchProducts } from "../../../../lib/in-store-sales/products"
import { getShop } from "../../../../lib/in-store-sales/shops"
import { StaffRequest } from "../../../../lib/staff-access/guard"
import { parse } from "../../../../lib/team-orders/rules"

const Query = z.object({
  shop_id: z.string().min(1),
  q: z.string().max(200).optional(),
})

export async function GET(req: StaffRequest, res: MedusaResponse) {
  const { shop_id, q } = parse(Query, req.query)
  const shop = await getShop(req.scope, shop_id!, req.staffScope)
  res.json({ products: await searchProducts(req.scope, shop, q) })
}
