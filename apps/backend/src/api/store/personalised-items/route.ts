import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { addPersonalisedItem } from "../../../lib/jersey-options/cart"
import { PersonalisedItemInput } from "../../../lib/jersey-options/rules"
import { parse } from "../../../lib/team-orders/rules"

/** Adds one jersey with a customer's name and number to a cart. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await addPersonalisedItem(req.scope, parse(PersonalisedItemInput, req.body))
  res.json({ success: true })
}
