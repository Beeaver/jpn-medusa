import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import {
  getConversation,
  getStaff,
  sendDesign,
} from "../../../../../lib/team-orders/designs"
import { MAX_TEXT } from "../../../../../lib/team-orders/limits"
import { parse } from "../../../../../lib/team-orders/rules"

const Body = z.object({ text: z.string().trim().max(MAX_TEXT).optional() })

/** A form with the pictures in `files` (see `designUpload`) and maybe `text`. */
export async function POST(
  req: AuthenticatedMedusaRequest & { files?: { buffer: Buffer }[] },
  res: MedusaResponse
) {
  const { id } = req.params
  const { text } = parse(Body, req.body ?? {})
  const staff = await getStaff(req.scope, req.auth_context.actor_id)
  const { emailed } = await sendDesign(req.scope, id, staff, {
    text: text || null,
    files: req.files ?? [],
  })
  res.json({
    conversation: await getConversation(req.scope, id, { withStaff: true }),
    emailed,
  })
}
