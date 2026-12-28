import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { testConnection } from "../../../../lib/esewa/admin"

export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.json(await testConnection())
}
