import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { archivedRows, PAGE_SIZE } from "../../../../lib/saleor-archive/read"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : ""
  const offset = Math.max(0, Math.trunc(Number(req.query.offset)) || 0)
  res.json({
    ...(await archivedRows(req.scope, req.params.table, search, offset)),
    limit: PAGE_SIZE,
  })
}
