import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { assertOwnTeamOrder } from "../../../../../../../lib/team-orders/customer"
import {
  answerShop,
  getConversation,
} from "../../../../../../../lib/team-orders/designs"
import { MAX_TEXT } from "../../../../../../../lib/team-orders/limits"
import { parse } from "../../../../../../../lib/team-orders/rules"

const text = z.string().trim().min(1).max(MAX_TEXT)
const version = z.number().int()
const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("message"), text }).strict(),
  z.object({ kind: z.literal("changes"), text, version }).strict(),
  z.object({ kind: z.literal("approval"), version }).strict(),
])

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const { id } = req.params
  const answer = parse(Body, req.body)
  await assertOwnTeamOrder(req.scope, req.auth_context.actor_id, id)
  await answerShop(req.scope, id, answer)
  res.json({ conversation: await getConversation(req.scope, id) })
}
