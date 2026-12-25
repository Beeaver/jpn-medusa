import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { archivedTables } from "../../../lib/saleor-archive/read"

/** Full access only: routes that rules.ts doesn't list are refused to others. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ tables: await archivedTables(req.scope) })
}
