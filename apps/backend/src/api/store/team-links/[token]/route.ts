import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { getTeamLink, saveTeamLink } from "../../../../lib/team-orders/orders"
import { parse, PlayersInput } from "../../../../lib/team-orders/rules"

const Body = z
  .object({
    revision: z.number().int(),
    players: PlayersInput,
    /** False saves an unfinished list to continue later. */
    submit: z.boolean(),
  })
  .strict()

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.set("Cache-Control", "no-store")
  res.json({ team: await getTeamLink(req.scope, req.params.token) })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await saveTeamLink(req.scope, req.params.token, parse(Body, req.body))
  res.json({ team: await getTeamLink(req.scope, req.params.token) })
}
