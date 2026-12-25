import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { customerArchive } from "../../../../../lib/saleor-archive/read"

/** Saleor's note on an imported customer. Nothing about their orders. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "customer",
    fields: ["metadata"],
    filters: { id: req.params.id },
  })
  const saleorId = data[0]?.metadata?.saleor_id
  res.json({ history: saleorId ? await customerArchive(req.scope, String(saleorId)) : null })
}
