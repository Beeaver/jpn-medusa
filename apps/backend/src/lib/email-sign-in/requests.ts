import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  generateEntityId,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { signInEmail } from "./email"
import {
  EXPIRES_IN_MINUTES,
  findSendLimit,
  hashSecret,
  isSameHash,
  MAX_ATTEMPTS,
  MAX_PER_HOUR_IN_TOTAL,
  newCode,
  newLinkSecret,
  normalizeCode,
  normalizeEmail,
  parseLinkToken,
  toLinkToken,
  toNextPath,
} from "./rules"

const TABLE = "email_sign_in_request"

const BAD_CODE = "That code is wrong or has expired. Check it, or ask for a new one."
const BAD_LINK = "This sign-in link has expired or was already used. Please ask for a new one."

/** Whether this server can send the emails. Development prints them. */
export const isEmailSignInAvailable = () =>
  process.env.NODE_ENV !== "production" ||
  !!(process.env.SMTP_HOST && process.env.SMTP_FROM)

const secretKey = (container: MedusaContainer) =>
  String(
    container.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig.http
      .jwtSecret
  )

/** Emails a code and a link. The answer never says whether an account exists. */
export async function sendSignInEmail(
  container: MedusaContainer,
  input: { email: string; channel: string; next?: string }
): Promise<{ request_id: string }> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const email = normalizeEmail(input.email)
  const id = generateEntityId(undefined, "signin")
  const code = newCode()
  const linkSecret = newLinkSecret()
  const key = secretKey(container)
  const now = new Date()

  await pg.transaction(async (trx) => {
    // One request per address at a time, so parallel ones cannot pass the limit.
    await trx.raw("select pg_advisory_xact_lock(hashtext(?))", [`${TABLE}:${email}`])
    await trx(TABLE)
      .where("created_at", "<", new Date(now.getTime() - 2 * 86_400_000))
      .delete()

    const earlier: { created_at: Date }[] = await trx(TABLE)
      .select("created_at")
      .where({ email })
      .where("created_at", ">", new Date(now.getTime() - 86_400_000))
    const [{ count }] = await trx(TABLE)
      .where("created_at", ">", new Date(now.getTime() - 3_600_000))
      .count({ count: "*" })
    const limit =
      findSendLimit(earlier.map((r) => new Date(r.created_at)), now) ??
      (Number(count) >= MAX_PER_HOUR_IN_TOTAL
        ? "We can't send sign-in emails right now. Please try again later."
        : undefined)
    if (limit) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, limit)
    }

    await trx(TABLE).insert({
      id,
      email,
      code_hash: hashSecret(id, code, key),
      link_hash: hashSecret(id, linkSecret, key),
      next: toNextPath(input.next),
      expires_at: new Date(now.getTime() + EXPIRES_IN_MINUTES * 60_000),
      created_at: now,
      updated_at: now,
    })
  })

  const link = new URL(
    `/${input.channel}/sign-in`,
    process.env.STOREFRONT_URL || "http://localhost:8000"
  )
  link.searchParams.set("token", toLinkToken(id, linkSecret))

  try {
    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: email,
      channel: "email",
      template: "sign-in",
      content: signInEmail({ code, link: link.toString() }),
    })
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Could not send a sign-in email: ${(error as Error).message}`)
    // Nothing was sent, so it should not count against the customer.
    await pg(TABLE).where({ id }).delete()
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "We couldn't send the email. Please try again in a moment."
    )
  }
  return { request_id: id }
}

/** Uses up a code or a link and returns the email address it proves. */
export async function redeemSignIn(
  container: MedusaContainer,
  input: { request_id: string; code: string } | { token: string }
): Promise<{ email: string; next: string }> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const key = secretKey(container)
  const isLink = "token" in input
  const link = isLink ? parseLinkToken(input.token) : undefined
  const id = isLink ? link?.requestId : input.request_id
  const secret = isLink ? link?.secret : normalizeCode(input.code)
  const refuse = () =>
    new MedusaError(MedusaError.Types.NOT_ALLOWED, isLink ? BAD_LINK : BAD_CODE)

  if (!id || !secret) {
    throw refuse()
  }

  const open = () =>
    pg(TABLE)
      .where({ id })
      .whereNull("used_at")
      .where("expires_at", ">", new Date())

  // Counted before the check, so parallel guesses cannot exceed the limit. The
  // link's secret is too long to guess and works even after wrong codes.
  const [request] = isLink
    ? await open().select("*")
    : await open()
        .where("attempts", "<", MAX_ATTEMPTS)
        .update({ attempts: pg.raw("attempts + 1") })
        .returning("*")
  const expected = isLink ? request?.link_hash : request?.code_hash
  if (!request || !isSameHash(hashSecret(id, secret, key), expected)) {
    throw refuse()
  }

  const used = await open().update({ used_at: new Date() })
  if (!used) {
    throw refuse()
  }
  return { email: request.email, next: request.next }
}
