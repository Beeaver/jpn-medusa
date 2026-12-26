import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { signInByEmail } from "../../../../lib/email-sign-in/account"
import { redeemSignIn } from "../../../../lib/email-sign-in/requests"
import type { VerifySignInCode } from "../validators"

export const POST = async (
  req: MedusaRequest<VerifySignInCode>,
  res: MedusaResponse
) => {
  const { email, next } = await redeemSignIn(req.scope, req.validatedBody)
  res.json({ token: await signInByEmail(req.scope, email), next })
}
