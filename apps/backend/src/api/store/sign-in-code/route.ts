import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  isEmailSignInAvailable,
  sendSignInEmail,
} from "../../../lib/email-sign-in/requests"
import { EXPIRES_IN_MINUTES, RESEND_SECONDS } from "../../../lib/email-sign-in/rules"
import type { SendSignInCode } from "./validators"

/** Lets the storefront fall back to passwords until email is set up. */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  res.json({ available: isEmailSignInAvailable() })
}

export const POST = async (
  req: MedusaRequest<SendSignInCode>,
  res: MedusaResponse
) => {
  if (!isEmailSignInAvailable()) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Signing in by email isn't available yet."
    )
  }
  const { request_id } = await sendSignInEmail(req.scope, req.validatedBody)
  res.json({
    request_id,
    expires_in: EXPIRES_IN_MINUTES * 60,
    resend_in: RESEND_SECONDS,
  })
}
