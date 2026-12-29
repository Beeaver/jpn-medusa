import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  checkStatus,
  esewaOptions,
  newTransactionUuid,
} from "../../modules/esewa/lib"
import { refreshPayment } from "./ledger"
import { EsewaPayment } from "./rules"
import { getLedger, settleCart } from "./settle"

/** A payment as the admin shows it. */
export type PaymentRow = EsewaPayment & {
  order_number: number | null
  customer: string | null
  phone: string | null
}

export type PaymentList = {
  payments: PaymentRow[]
  count: number
  attention: number
}

export type Connection = {
  environment: string
  product_code: string
  ok: boolean
  ms: number
  error: string | null
}

const ATTENTION = { problem: { $ne: null }, resolved_at: null }

async function toRows(
  container: MedusaContainer,
  payments: EsewaPayment[]
): Promise<PaymentRow[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const ids = (key: "order_id" | "cart_id") => [
    ...new Set(payments.flatMap((payment) => payment[key] ?? [])),
  ]
  const [{ data: orders }, { data: carts }] = await Promise.all([
    query.graph({
      entity: "order",
      fields: ["id", "display_id"],
      filters: { id: ids("order_id") },
    }),
    query.graph({
      entity: "cart",
      fields: [
        "id",
        "email",
        "shipping_address.first_name",
        "shipping_address.last_name",
        "shipping_address.phone",
      ],
      filters: { id: ids("cart_id") },
    }),
  ])
  return payments.map((payment) => {
    const order = orders.find(({ id }) => id === payment.order_id)
    const cart = carts.find(({ id }) => id === payment.cart_id)
    const address = cart?.shipping_address
    return {
      ...payment,
      order_number: order ? Number(order.display_id) : null,
      customer:
        [address?.first_name, address?.last_name].filter(Boolean).join(" ") ||
        cart?.email ||
        null,
      phone: address?.phone ?? null,
    }
  })
}

/** Payments that eSewa confirmed, or only those with something to do. */
export async function listPayments(
  container: MedusaContainer,
  { attention, limit, offset }: { attention: boolean; limit: number; offset: number }
): Promise<PaymentList> {
  const ledger = getLedger(container)
  const [[payments, count], [, open]] = await Promise.all([
    ledger.listAndCountEsewaTransactions(
      (attention
        ? ATTENTION
        : {
            status: ["COMPLETE", "PARTIAL_REFUND", "FULL_REFUND"],
          }) as object,
      { order: { created_at: "DESC" }, take: limit, skip: offset }
    ),
    ledger.listAndCountEsewaTransactions(ATTENTION as object, { take: 1 }),
  ])
  return {
    payments: await toRows(container, payments as unknown as EsewaPayment[]),
    count,
    attention: open,
  }
}

/** The confirmed eSewa payments of an order. */
export async function listOrderPayments(
  container: MedusaContainer,
  orderId: string
): Promise<EsewaPayment[]> {
  const payments = await getLedger(container).listEsewaTransactions(
    { order_id: orderId, ref_id: { $ne: null } } as object,
    { order: { created_at: "DESC" } }
  )
  return payments as unknown as EsewaPayment[]
}

async function getPayment(container: MedusaContainer, id: string) {
  const [payment] = await getLedger(container).listEsewaTransactions({ id })
  if (!payment) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Payment not found")
  }
  return payment as unknown as EsewaPayment
}

/** Asks eSewa now, and places the order if that is possible after all. */
export async function checkPayment(container: MedusaContainer, id: string) {
  const payment = await getPayment(container, id)
  const options = esewaOptions()
  if (
    payment.environment !== options.environment ||
    payment.product_code !== options.productCode
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This payment was made with other eSewa settings"
    )
  }
  try {
    await refreshPayment(getLedger(container), options, payment)
  } catch {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "eSewa gave no answer. Try again in a few minutes."
    )
  }
  if (payment.cart_id && !payment.resolved_at) {
    await settleCart(container, payment.cart_id)
  }
}

/** Staff have sorted it out, for example sent the money back. */
export async function resolvePayment(
  container: MedusaContainer,
  id: string,
  by: string
) {
  const payment = await getPayment(container, id)
  if (!payment.problem || payment.resolved_at) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "There is nothing to do for this payment"
    )
  }
  await getLedger(container).updateEsewaTransactions({
    id,
    resolved_at: new Date(),
    resolved_by: by,
    refund_due: "0",
    next_check_at: null,
  })
}

/** Asks eSewa about a payment that does not exist, to see if it answers. */
export async function testConnection(): Promise<Connection> {
  const options = esewaOptions()
  const start = Date.now()
  let error: string | null = null
  try {
    await checkStatus(options, "10", newTransactionUuid())
  } catch (e) {
    error = (e as Error).message
  }
  return {
    environment: options.environment,
    product_code: options.productCode,
    ok: !error,
    ms: Date.now() - start,
    error,
  }
}
