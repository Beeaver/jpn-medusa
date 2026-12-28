import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listPayments } from "../../../lib/esewa/admin"

// Not in lib/staff-access/rules.ts, so only staff with full access get in.

const PAGE = 20

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0)
  res.json(
    await listPayments(req.scope, {
      attention: req.query.show !== "all",
      limit: PAGE,
      offset,
    })
  )
}
