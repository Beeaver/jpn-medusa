import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { setPrintSettings } from "../../../../lib/jersey-options/store"
import { parse } from "../../../../lib/team-orders/rules"

const Body = z
  .object({
    print_charge: z.number().int().min(0).max(100_000).nullable(),
    print_note: z.string().trim().max(200).nullable(),
  })
  .strict()

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const settings = parse(Body, req.body)
  await setPrintSettings(req.scope, settings)
  res.json({ settings })
}
