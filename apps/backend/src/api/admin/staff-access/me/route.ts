import { MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { StaffRequest } from "../../../../lib/staff-access/guard"

/** Lets the admin show people which channels they work in. */
export async function GET(req: StaffRequest, res: MedusaResponse) {
  const scope = req.staffScope
  if (!scope || scope.full) {
    return res.json({ full_access: true, channels: [] })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: channels } = scope.channelIds.length
    ? await query.graph({
        entity: "sales_channel",
        fields: ["id", "name"],
        filters: { id: scope.channelIds },
      })
    : { data: [] }
  res.json({ full_access: false, channels })
}
