import { MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  listSales,
  recordSale,
  SaleBody,
} from "../../../lib/in-store-sales/sales"
import type { SaleInput } from "../../../lib/in-store-sales/shared"
import { StaffRequest } from "../../../lib/staff-access/guard"
import { parse } from "../../../lib/team-orders/rules"

const Query = z.object({
  shop_id: z.string().min(1),
  /** A day in Nepal. Today when left out. */
  date: z.iso.date().optional(),
})

/** One shop's in-store sales on a day, with what was taken per method. */
export async function GET(req: StaffRequest, res: MedusaResponse) {
  const { shop_id, date } = parse(Query, req.query)
  res.json(
    await listSales(req.scope, { shop_id: shop_id!, date }, req.staffScope)
  )
}

export async function POST(req: StaffRequest, res: MedusaResponse) {
  res.json(
    await recordSale(req.scope, parse(SaleBody, req.body) as SaleInput, {
      id: req.auth_context.actor_id,
      scope: req.staffScope,
    })
  )
}
