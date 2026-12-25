import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { orderArchive } from "../../../../../lib/saleor-archive/read"

/** Saleor's timeline and payment attempts of an imported order. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["metadata"],
    filters: { id: req.params.id },
  })
  const saleorId = data[0]?.metadata?.saleor_id
  res.json({ history: saleorId ? await orderArchive(req.scope, String(saleorId)) : null })
}
