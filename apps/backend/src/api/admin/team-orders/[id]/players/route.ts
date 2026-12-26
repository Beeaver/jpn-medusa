import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  getTeamOrder,
  saveTeamOrderPlayers,
} from "../../../../../lib/team-orders/orders"
import { parse, PlayersInput } from "../../../../../lib/team-orders/rules"

const Body = z
  .object({ revision: z.number().int(), players: PlayersInput })
  .strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await saveTeamOrderPlayers(req.scope, req.params.id, parse(Body, req.body))
  res.json({ team_order: await getTeamOrder(req.scope, req.params.id) })
}
