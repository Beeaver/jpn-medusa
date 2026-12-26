import { z } from "zod"

export const SendSignInCode = z.object({
  email: z.string().trim().max(254).email("Please enter a valid email address."),
  /** Storefront channel the link opens in. */
  channel: z.string().regex(/^[a-z0-9-]+$/),
  /** Page to open after signing in, such as /checkout. */
  next: z.string().max(200).optional(),
})
export type SendSignInCode = z.infer<typeof SendSignInCode>

/** Either the code with its request, or the token from the link. */
export const VerifySignInCode = z.union([
  z.object({ request_id: z.string().max(64), code: z.string().max(32) }).strict(),
  z.object({ token: z.string().max(200) }).strict(),
])
export type VerifySignInCode = z.infer<typeof VerifySignInCode>
