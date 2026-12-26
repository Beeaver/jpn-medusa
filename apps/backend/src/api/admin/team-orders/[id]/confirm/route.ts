import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  confirmTeamOrder,
  getTeamOrder,
} from "../../../../../lib/team-orders/orders"
import { parse } from "../../../../../lib/team-orders/rules"

const Body = z.object({ allow_backorder: z.boolean().default(false) }).strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { allow_backorder = false } = parse(Body, req.body)
  await confirmTeamOrder(req.scope, req.params.id, { allow_backorder })
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}
