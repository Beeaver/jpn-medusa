import { MedusaResponse } from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { dayInNepal } from "../../../lib/in-store-sales/shared"
import { salesReport } from "../../../lib/sales-report/report"
import { PERIODS } from "../../../lib/sales-report/shared"
import { StaffRequest } from "../../../lib/staff-access/guard"
import { parse } from "../../../lib/team-orders/rules"

const Query = z.object({
  period: z.enum(PERIODS).default("day"),
  /** Any day of the period, in Nepal. Today when left out. */
  date: z.iso.date().optional(),
})

/** Orders, products and amounts per channel, for a period and those before it. */
export async function GET(req: StaffRequest, res: MedusaResponse) {
  const { period = "day", date = dayInNepal(new Date()) } = parse(
    Query as z.ZodType<z.infer<typeof Query>>,
    req.query
  )
  res.json(await salesReport(req.scope, { period, date }, req.staffScope))
}
