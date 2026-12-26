import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { addTeamOrder } from "../../../lib/team-orders/cart"
import { parse, TeamOrderInput } from "../../../lib/team-orders/rules"

/** Adds a team order to a cart, or replaces one that is in it. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const id = await addTeamOrder(req.scope, parse(TeamOrderInput, req.body))
  res.json({ team_order: { id } })
}
