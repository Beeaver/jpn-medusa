import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SizeGuideInput } from "../../../../lib/jersey-options/rules"
import { saveSizeGuide } from "../../../../lib/jersey-options/store"
import { parse } from "../../../../lib/team-orders/rules"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.json({ id: await saveSizeGuide(req.scope, parse(SizeGuideInput, req.body)) })
}
