import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { JERSEY_ROLES, parse } from "../../../../lib/team-orders/rules"
import { setTeamProducts } from "../../../../lib/team-orders/store"

const Body = z
  .object({
    product_ids: z.array(z.string().min(1)).min(1).max(200),
    /** Null takes the products off team orders. */
    role: z.enum(JERSEY_ROLES).nullable(),
  })
  .strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { product_ids, role } = parse(Body, req.body)
  await setTeamProducts(req.scope, [...new Set(product_ids)], role)
  res.json({ product_ids, role })
}
