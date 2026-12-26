import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { parse } from "../../../lib/team-orders/rules"
import {
  getPricing,
  listTeamProducts,
  setPricing,
} from "../../../lib/team-orders/store"

// Not in lib/staff-access/rules.ts, so only staff with full access get in.

const amount = z.number().int().min(0).max(100_000).nullable()

const Body = z
  .object({
    min_quantity: amount,
    printing_charge: amount,
    discount_percent: z.number().int().min(0).max(100).nullable(),
    discount_from: amount,
  })
  .strict()

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const [products, pricing] = await Promise.all([
    listTeamProducts(req.scope),
    getPricing(req.scope),
  ])
  res.json({ products: Object.fromEntries(products), pricing })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await setPricing(req.scope, parse(Body, req.body))
  res.json({ pricing: await getPricing(req.scope) })
}
