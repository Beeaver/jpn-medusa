import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { listCustomerTeamOrders } from "../../../../../lib/team-orders/customer"
import { parse } from "../../../../../lib/team-orders/rules"

const Query = z.object({ order_id: z.string().min(1) })

// Medusa requires a signed-in customer for everything under /store/customers/me.
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const { order_id } = parse(Query, req.query)
  res.set("Cache-Control", "no-store")
  res.json({
    team_orders: await listCustomerTeamOrders(
      req.scope,
      req.auth_context.actor_id,
      order_id
    ),
  })
}
