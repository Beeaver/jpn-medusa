import { createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto"

/** How long a code and its link work. */
export const EXPIRES_IN_MINUTES = 10
/** Codes a customer may type per email before asking for a new one. */
export const MAX_ATTEMPTS = 5
/** Wait before another email to the same address. */
export const RESEND_SECONDS = 30
/** Emails per address. They limit guessing as well as unwanted mail. */
export const MAX_PER_HOUR = 6
export const MAX_PER_DAY = 15
/** Emails to all addresses together, so abuse cannot run up the mail bill. */
export const MAX_PER_HOUR_IN_TOTAL = 300
/** How long the customer stays signed in. */
export const SIGNED_IN_DAYS = 30

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0")
export const newLinkSecret = () => randomBytes(32).toString("base64url")

/** The request id makes the same code hash differently in every email. */
export const hashSecret = (requestId: string, secret: string, key: string) =>
  createHmac("sha256", `email-sign-in:${key}`)
    .update(`${requestId}:${secret}`)
    .digest("hex")

export function isSameHash(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)]
  return left.length === right.length && timingSafeEqual(left, right)
}

export const normalizeEmail = (value: string) => value.trim().toLowerCase()

/** Digits only, as people paste "123 456". */
export const normalizeCode = (value: string) => value.replace(/\D/g, "")

/** The link's token carries the request id, so it needs no other state. */
export const toLinkToken = (requestId: string, secret: string) =>
  `${requestId}.${secret}`

export function parseLinkToken(token: string) {
  const [requestId, secret, ...rest] = token.split(".")
  return requestId && secret && !rest.length ? { requestId, secret } : undefined
}

/** Only pages of our own store: "/checkout", never "//evil.example". */
export const toNextPath = (value?: string) =>
  value && /^(\/[a-z0-9_-]+)+(\?[a-z0-9_=&-]+)?$/i.test(value) ? value : "/account"

/**
 * Why no email may be sent now, given when the earlier ones went to the same
 * address in the last day.
 */
export function findSendLimit(sentAt: Date[], now: Date): string | undefined {
  const agesInSeconds = sentAt.map((at) => (now.getTime() - at.getTime()) / 1000)
  if (agesInSeconds.some((age) => age < RESEND_SECONDS)) {
    return "We just sent you an email. Please wait a moment before asking for another."
  }
  if (
    agesInSeconds.filter((age) => age < 3600).length >= MAX_PER_HOUR ||
    agesInSeconds.filter((age) => age < 86_400).length >= MAX_PER_DAY
  ) {
    return "Too many sign-in emails were sent to this address. Please try again later."
  }
  return undefined
}
