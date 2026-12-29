import { MedusaResponse } from "@medusajs/framework/http"
import { listShops } from "../../../../lib/in-store-sales/shops"
import { StaffRequest } from "../../../../lib/staff-access/guard"

/** The shops the signed-in person may record sales for. */
export async function GET(req: StaffRequest, res: MedusaResponse) {
  res.json({ shops: await listShops(req.scope, req.staffScope) })
}
