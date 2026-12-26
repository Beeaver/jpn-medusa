import { MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { StaffRequest } from "../../../lib/staff-access/guard"
import { listTeamOrders } from "../../../lib/team-orders/orders"
import { parse, TEAM_STATUSES } from "../../../lib/team-orders/rules"

const Query = z.object({
  q: z.string().optional(),
  status: z.enum(TEAM_STATUSES).optional(),
  order_id: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

export async function GET(req: StaffRequest, res: MedusaResponse) {
  const scope = req.staffScope
  res.json(
    await listTeamOrders(req.scope, {
      ...parse(Query, req.query),
      // Limited staff see their own channels. Secret API keys have no scope.
      channel_ids: scope && !scope.full ? scope.channelIds : undefined,
    })
  )
}
