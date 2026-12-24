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
    status: "https://uat.esewa.com.np/api/epay/transaction/status/",
  },
  live: {
    form: "https://epay.esewa.com.np/api/epay/main/v2/form",
    status: "https://epay.esewa.com.np/api/epay/transaction/status/",
  },
}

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

/** eSewa wants plain decimal strings such as "2150" or "2150.5". */
export function formatAmount(amount: unknown): string {
  const value = Number(
    typeof amount === "object" && amount !== null && "numeric" in amount
      ? (amount as { numeric: number }).numeric
      : amount
  )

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
  | "AMBIGIOUS"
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
      return "pending"
    case "CANCELED":
    case "FULL_REFUND":
      return "canceled"
    case "PARTIAL_REFUND":
      return "captured"
    default:
      return "error"
  }
}

export async function checkStatus(
  options: ResolvedEsewaOptions,
  totalAmount: string,
  transactionUuid: string,
  fetchImpl: typeof fetch = fetch
): Promise<EsewaStatusResponse> {
  const url = new URL(options.statusUrl)
  url.searchParams.set("product_code", options.productCode)
  url.searchParams.set("total_amount", totalAmount)
  url.searchParams.set("transaction_uuid", transactionUuid)

  const res = await fetchImpl(url.toString(), {
    headers: { accept: "application/json" },
  })

  const body = (await res.json().catch(() => ({}))) as EsewaStatusResponse

  if (!res.ok || body.code !== undefined) {
    throw new Error(
      `eSewa status check failed (${res.status}): ${
        body.error_message || "unknown error"
      }`
    )
  }

  return body
}

export type EsewaTransaction = {
  transaction_uuid: string
  total_amount: string
}

/** Earlier transactions kept on a session, newest first. */
export const MAX_PREVIOUS_TRANSACTIONS = 10

/**
 * Every transaction a session has started, current first. A customer can
 * still be paying an earlier one when the cart total changes, so all of them
 * are checked before deciding the payment did not happen.
 */
export function sessionTransactions(
  data: Record<string, unknown> = {}
): EsewaTransaction[] {
  const list: EsewaTransaction[] = []
  const add = (t: unknown) => {
    const tx = t as Partial<EsewaTransaction> | undefined
    if (
      typeof tx?.transaction_uuid === "string" &&
      typeof tx?.total_amount === "string" &&
      !list.some((l) => l.transaction_uuid === tx.transaction_uuid)
    ) {
      list.push({
        transaction_uuid: tx.transaction_uuid,
        total_amount: tx.total_amount,
      })
    }
  }

  add(data)
  if (Array.isArray(data.previous_transactions)) {
    data.previous_transactions.forEach(add)
  }

  return list
}

export type PaidLookup =
  | {
      kind: "paid"
      transaction: EsewaTransaction
      response: EsewaStatusResponse
      /** Paid amount minus the amount now due; positive means overpaid. */
      difference: number
    }
  | { kind: "underpaid"; transaction: EsewaTransaction; response: EsewaStatusResponse }
  | { kind: "unpaid"; response: EsewaStatusResponse }

/**
 * Checks the session's transactions against eSewa's status API and returns
 * the first one eSewa reports COMPLETE. A failed status call for the current
 * transaction is thrown, so a network error is never read as "not paid".
 */
export async function findPaidTransaction(
  options: ResolvedEsewaOptions,
  data: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
): Promise<PaidLookup> {
  const transactions = sessionTransactions(data)

  if (!transactions.length) {
    throw new Error("eSewa: payment session has no transaction")
  }

  const due = Number(transactions[0].total_amount)
  let current: EsewaStatusResponse | undefined

  for (const [i, tx] of transactions.entries()) {
    let response: EsewaStatusResponse
    try {
      response = await checkStatus(
        options,
        tx.total_amount,
        tx.transaction_uuid,
        fetchImpl
      )
    } catch (e) {
      if (i === 0) {
        throw e
      }
      continue
    }

    if (i === 0) {
      current = response
    }

    if (response.status === "COMPLETE") {
      const difference = Number(tx.total_amount) - due
      return difference < 0
        ? { kind: "underpaid", transaction: tx, response }
        : { kind: "paid", transaction: tx, response, difference }
    }
  }

  return { kind: "unpaid", response: current as EsewaStatusResponse }
}
