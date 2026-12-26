import { model } from "@medusajs/framework/utils"

/** One sign-in email: a code to type, and a link that does the same. */
const EmailSignInRequest = model
  .define("email_sign_in_request", {
    id: model.id({ prefix: "signin" }).primaryKey(),
    /** Always lowercase. */
    email: model.text(),
    /** Keyed hashes; the code and the link exist only in the email. */
    code_hash: model.text(),
    link_hash: model.text(),
    /** Storefront path to open after signing in, without the channel. */
    next: model.text(),
    /** Wrong or right, every code typed counts. */
    attempts: model.number().default(0),
    expires_at: model.dateTime(),
    used_at: model.dateTime().nullable(),
  })
  .indexes([{ on: ["email", "created_at"] }, { on: ["created_at"] }])

export default EmailSignInRequest
