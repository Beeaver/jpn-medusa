import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  getConversation,
  getStaff,
  sendShopMessage,
} from "../../../../../lib/team-orders/designs"
import { MAX_TEXT } from "../../../../../lib/team-orders/limits"
import { parse } from "../../../../../lib/team-orders/rules"

const Body = z.object({ text: z.string().trim().min(1).max(MAX_TEXT) }).strict()

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const { id } = req.params
  const { text } = parse(Body, req.body)
  const staff = await getStaff(req.scope, req.auth_context.actor_id)
  const { emailed } = await sendShopMessage(req.scope, id, staff, text)
  res.json({
    conversation: await getConversation(req.scope, id, { withStaff: true }),
    emailed,
  })
}
