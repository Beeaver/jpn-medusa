import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { setJerseyProducts } from "../../../../lib/jersey-options/store"
import { parse } from "../../../../lib/team-orders/rules"

const Body = z
  .object({
    product_ids: z.array(z.string().min(1)).min(1).max(200),
    /** What is left out stays as it is. */
    personalise: z.boolean().optional(),
    /** Null goes back to the default guide. */
    size_guide_id: z.string().min(1).nullable().optional(),
  })
  .strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { product_ids, ...changes } = parse(Body, req.body)
  await setJerseyProducts(req.scope, [...new Set(product_ids)], changes)
  res.json({ product_ids })
}
