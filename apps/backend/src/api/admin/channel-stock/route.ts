import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { listChannelStock } from "../../../lib/channel-stock/list"

const Query = z.object({
  sales_channel_id: z.string().min(1),
  q: z.string().optional(),
  stock: z.enum(["all", "in_stock", "out_of_stock"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

/** Stock of the products in a sales channel, at the locations it sells from. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = Query.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join(", ")
    )
  }
  res.json(await listChannelStock(req.scope, parsed.data))
}
