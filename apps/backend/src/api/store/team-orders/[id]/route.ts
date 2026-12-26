import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getCartTeamOrder, removeTeamOrder } from "../../../../lib/team-orders/cart"

// As in Medusa's own cart routes, knowing the cart's id is what gives access.

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { teamOrder } = await getCartTeamOrder(
    req.scope,
    String(req.query.cart_id),
    req.params.id
  )
  const { id, team_name, jerseys, players, sizes_on_order } = teamOrder
  res.json({ team_order: { id, team_name, jerseys, players, sizes_on_order } })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  await removeTeamOrder(req.scope, String(req.query.cart_id), req.params.id)
  res.json({ id: req.params.id, object: "team_order", deleted: true })
}
