import crypto from "crypto"

export type EsewaEnvironment = "test" | "live"

export type EsewaOptions = {
  productCode?: string
  secretKey?: string
  environment?: EsewaEnvironment | string
  storefrontUrl?: string
  formUrl?: string
  statusUrl?: string
}

export type ResolvedEsewaOptions = {
  productCode: string
  secretKey: string
  environment: EsewaEnvironment
  storefrontUrl: string
  formUrl: string
  statusUrl: string
}

/**
 * Public UAT values published in eSewa's ePay v2 developer guide.
 * They only work against eSewa's test (UAT) servers.
 */
export const ESEWA_TEST_PRODUCT_CODE = "EPAYTEST"
export const ESEWA_TEST_SECRET_KEY = "8gBm/:&EnhH.1/q"

const URLS: Record<EsewaEnvironment, { form: string; status: string }> = {
  test: {
    form: "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
    status: "https://rc.esewa.com.np/api/epay/transaction/status/",
  },
  live: {
    form: "https://epay.esewa.com.np/api/epay/main/v2/form",
    status: "https://epay.esewa.com.np/api/epay/transaction/status/",
  },
}

/** The provider's id in Medusa: its identifier and the id in medusa-config. */
export const ESEWA_PROVIDER_ID = "pp_esewa_esewa"

export const SIGNED_FIELD_NAMES = "total_amount,transaction_uuid,product_code"

export function resolveOptions(options: EsewaOptions): ResolvedEsewaOptions {
  const environment: EsewaEnvironment =
    options.environment === "live" ? "live" : "test"

  if (environment === "live" && (!options.productCode || !options.secretKey)) {
    throw new Error(
      "eSewa: ESEWA_PRODUCT_CODE and ESEWA_SECRET_KEY are required when ESEWA_ENVIRONMENT=live"
    )
  }

  return {
    environment,
    productCode:
      options.productCode ||
      (environment === "test" ? ESEWA_TEST_PRODUCT_CODE : ""),
    secretKey:
      options.secretKey ||
      (environment === "test" ? ESEWA_TEST_SECRET_KEY : ""),
    storefrontUrl: (options.storefrontUrl || "http://localhost:8000").replace(
      /\/+$/,
      ""
    ),
    formUrl: options.formUrl || URLS[environment].form,
    statusUrl: options.statusUrl || URLS[environment].status,
  }
}

/** The options medusa-config.ts gives the provider, for code outside it. */
export const esewaOptions = (): ResolvedEsewaOptions =>
  resolveOptions({
    productCode: process.env.ESEWA_PRODUCT_CODE,
    secretKey: process.env.ESEWA_SECRET_KEY,
    environment: process.env.ESEWA_ENVIRONMENT || "test",
    storefrontUrl: process.env.STOREFRONT_URL,
    formUrl: process.env.ESEWA_FORM_URL,
    statusUrl: process.env.ESEWA_STATUS_URL,
  })

/** eSewa wants plain decimal strings such as "2150" or "2150.5". */
export function formatAmount(amount: unknown): string {
  // Medusa passes numbers, its BigNumber, or a raw { value: "2150" }.
  const raw =
    typeof amount === "object" && amount !== null
      ? ((amount as { numeric?: number }).numeric ??
        (amount as { value?: unknown }).value ??
        amount)
      : amount
  const value = Number(raw)

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`eSewa: invalid amount ${String(amount)}`)
  }

  return String(Math.round(value * 100) / 100)
}

/** HMAC-SHA256 over "name=value" pairs in signed_field_names order, base64. */
export function sign(
  fields: Record<string, string>,
  signedFieldNames: string,
  secretKey: string
): string {
  const message = signedFieldNames
    .split(",")
    .map((name) => `${name}=${fields[name] ?? ""}`)
    .join(",")

  return crypto
    .createHmac("sha256", secretKey)
    .update(message, "utf8")
    .digest("base64")
}

export function verifySignature(
  payload: Record<string, unknown>,
  secretKey: string
): boolean {
  const signedFieldNames = String(payload.signed_field_names || "")
  const signature = String(payload.signature || "")

  if (!signedFieldNames || !signature) {
    return false
  }

  const fields: Record<string, string> = {}
  for (const name of signedFieldNames.split(",")) {
    fields[name] = String(payload[name] ?? "")
  }

  const expected = Buffer.from(sign(fields, signedFieldNames, secretKey))
  const actual = Buffer.from(signature)

  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(expected, actual)
  )
}

/** Decodes the base64 JSON that eSewa appends to success_url as ?data=. */
export function decodeCallbackData(data: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(data, "base64").toString("utf8"))
}

export function newTransactionUuid(): string {
  return `jpn-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`
}

export type EsewaFormFields = Record<string, string>

export function buildFormFields(input: {
  totalAmount: string
  transactionUuid: string
  cartId?: string
  /** Storefront channel slug, so the customer returns to the same channel. */
  channel?: string
  options: ResolvedEsewaOptions
}): EsewaFormFields {
  const { totalAmount, transactionUuid, cartId, channel, options } = input
  const returnBase = `${options.storefrontUrl}/api/esewa`
  const cartSegment = [cartId, cartId ? channel : undefined]
    .filter((part): part is string => Boolean(part))
    .map((part) => `/${encodeURIComponent(part)}`)
    .join("")

  const fields: EsewaFormFields = {
    amount: totalAmount,
    tax_amount: "0",
    product_service_charge: "0",
    product_delivery_charge: "0",
    total_amount: totalAmount,
    transaction_uuid: transactionUuid,
    product_code: options.productCode,
    success_url: `${returnBase}/success${cartSegment}`,
    failure_url: `${returnBase}/failure${cartSegment}`,
    signed_field_names: SIGNED_FIELD_NAMES,
  }

  fields.signature = sign(fields, SIGNED_FIELD_NAMES, options.secretKey)

  return fields
}

export type EsewaStatus =
  | "PENDING"
  | "COMPLETE"
  | "FULL_REFUND"
  | "PARTIAL_REFUND"
  // eSewa's guide spells it both ways.
  | "AMBIGIOUS"
  | "AMBIGUOUS"
  | "NOT_FOUND"
  | "CANCELED"

export type EsewaStatusResponse = {
  product_code?: string
  transaction_uuid?: string
  total_amount?: number | string
  status?: EsewaStatus
  ref_id?: string | null
  refId?: string | null
  code?: number
  error_message?: string
}

export type SessionStatus =
  | "authorized"
  | "captured"
  | "pending"
  | "requires_more"
  | "error"
  | "canceled"

export function mapStatus(status?: string): SessionStatus {
  switch (status) {
    case "COMPLETE":
      return "captured"
    case "PENDING":
    case "AMBIGIOUS":
    case "AMBIGUOUS":
      return "pending"
    case "CANCELED":
    case "FULL_REFUND":
    case "PARTIAL_REFUND":
      return "canceled"
    default:
      return "error"
  }
}

/** A customer may be waiting for the answer. */
const STATUS_TIMEOUT_MS = 10_000

/**
 * Asks eSewa about one transaction. Throws when eSewa gives no usable answer,
 * so a failed call is never read as "not paid".
 */
export async function checkStatus(
  options: ResolvedEsewaOptions,
  totalAmount: string,
  transactionUuid: string,
  timeoutMs = STATUS_TIMEOUT_MS
): Promise<EsewaStatusResponse> {
  const url = new URL(options.statusUrl)
  url.searchParams.set("product_code", options.productCode)
  url.searchParams.set("total_amount", totalAmount)
  url.searchParams.set("transaction_uuid", transactionUuid)

  const res = await fetch(url.toString(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  })

  const body = (await res.json().catch(() => ({}))) as EsewaStatusResponse

  if (!res.ok || body.code !== undefined || !body.status) {
    throw new Error(
      `eSewa status check failed (${res.status}): ${
        body.error_message || "unknown error"
      }`
    )
  }

  // The answer has to be about this payment, for this amount.
  if (
    (body.transaction_uuid && body.transaction_uuid !== transactionUuid) ||
    (body.product_code && body.product_code !== options.productCode) ||
    (body.total_amount != null &&
      Number(String(body.total_amount).replace(/,/g, "")) !==
        Number(totalAmount))
  ) {
    throw new Error("eSewa answered about a different payment")
  }

  return body
}
