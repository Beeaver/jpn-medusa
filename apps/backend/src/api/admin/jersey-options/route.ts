import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  getPrintSettings,
  listJerseyProducts,
  listSizeGuides,
} from "../../../lib/jersey-options/store"

// Not in lib/staff-access/rules.ts, so only staff with full access get in.

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const [products, settings, size_guides] = await Promise.all([
    listJerseyProducts(req.scope),
    getPrintSettings(req.scope),
    listSizeGuides(req.scope),
  ])
  res.json({ products: Object.fromEntries(products), settings, size_guides })
}
