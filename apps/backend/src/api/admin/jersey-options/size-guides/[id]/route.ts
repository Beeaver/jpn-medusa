import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { SizeGuideInput } from "../../../../../lib/jersey-options/rules"
import {
  deleteSizeGuide,
  saveSizeGuide,
} from "../../../../../lib/jersey-options/store"
import { parse } from "../../../../../lib/team-orders/rules"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  await saveSizeGuide(req.scope, parse(SizeGuideInput, req.body), id)
  res.json({ id })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  await deleteSizeGuide(req.scope, req.params.id)
  res.json({ id: req.params.id, deleted: true })
}
