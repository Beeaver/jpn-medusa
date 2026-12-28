import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { resolvePayment } from "../../../../../lib/esewa/admin"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const [user] = await req.scope
    .resolve(Modules.USER)
    .listUsers({ id: req.auth_context.actor_id })
  await resolvePayment(req.scope, req.params.id, user?.email ?? "staff")
  res.json({ success: true })
}
