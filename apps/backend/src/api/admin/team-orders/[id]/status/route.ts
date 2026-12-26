import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  getTeamOrder,
  setTeamOrderStatus,
} from "../../../../../lib/team-orders/orders"
import { parse, PRODUCTION_STATUSES } from "../../../../../lib/team-orders/rules"

const Body = z.object({ status: z.enum(PRODUCTION_STATUSES) }).strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { status } = parse(Body, req.body)
  await setTeamOrderStatus(req.scope, req.params.id, status)
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}
