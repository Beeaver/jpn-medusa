import {
  PAYMENT_METHODS,
  PaymentMethod,
  readPaymentMethod,
} from "../../modules/saleor-payments/methods"
import type { SaleorFulfillment, SaleorOrder, SaleorOrderHistory, SaleorPayment } from "./source"

const CENT = 0.005

const round = (value: number) => Math.round(value * 1000) / 1000
const sum = (values: number[]) => round(values.reduce((total, v) => total + v, 0))

/** Saleor statuses of parcels that left the store, also when they came back. */
const HANDED_OVER = ["fulfilled", "returned", "refunded", "refunded_and_returned", "replaced"]

/** The name staff know a Saleor gateway or app by. */
export function paymentMethodName(gateway: string, methodType?: string | null): string {
  const last = gateway.split(/[.:]/).filter(Boolean).pop() ?? ""
  const name =
    last === "dummy"
      ? "Saleor Dummy gateway"
      : last === "manual"
        ? "Recorded by hand"
        : last.replace(/[-_]+/g, " ").trim()
  const label = name ? name[0].toUpperCase() + name.slice(1) : "Not recorded"
  return methodType ? `${label} (${methodType})` : label
}

/**
 * How the customer paid. The gateway says it for online payments. For those
 * recorded by hand it is on the order, or in the reference that staff typed.
 */
export function methodOf(
  payment: Pick<SaleorPayment, "gateway" | "methodType" | "reference">,
  details: Record<string, unknown> | null
): { method: PaymentMethod; label: string } {
  const chosen = Object.entries(details ?? {})
    .filter(([key, value]) => /^(payment[\s_-]*)?method$/i.test(key) && typeof value === "string")
    .map(([, value]) => value as string)
  const method = readPaymentMethod(
    payment.gateway,
    payment.methodType,
    ...chosen,
    payment.reference
  )
  return {
    method,
    label:
      method === "not-recorded"
        ? paymentMethodName(payment.gateway, payment.methodType)
        : PAYMENT_METHODS[method],
  }
}

/** Short text values only, so one odd entry can't bloat the order. */
export function readableDetails(details: Record<string, unknown> | null): Record<string, string> {
  return Object.fromEntries(
    Object.entries(details ?? {})
      .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value) && value !== "")
      .slice(0, 20)
      .map(([key, value]) => [key, String(value).slice(0, 500)])
  )
}

export type PaymentPlan = {
  status: "completed" | "partially_captured"
  amount: number
  captured: number
  refunded: number
  payments: SaleorPayment[]
  /** Saleor's own total for the order differs from its payments by this much. */
  difference: number
}

/** The order's payments, or nothing when no money was taken. */
export function planPayments(
  order: Pick<SaleorOrder, "id" | "total" | "paid" | "createdAt" | "chargeStatus">,
  history: SaleorOrderHistory
): PaymentPlan | undefined {
  let payments = history.payments.filter((p) => p.captured > CENT)
  if (!payments.length && order.paid > CENT) {
    // Saleor says it was paid but kept no payment, as with a gift card.
    payments = [
      {
        id: `order-${order.id}`,
        gateway: "",
        methodType: null,
        reference: null,
        status: order.chargeStatus,
        createdAt: order.createdAt,
        captured: order.paid,
        refunds: [],
        details: null,
      },
    ]
  }
  if (!payments.length) {
    return
  }
  const captured = sum(payments.map((p) => p.captured))
  const refunded = sum(payments.flatMap((p) => p.refunds.map((r) => r.amount)))
  const difference = round(captured - refunded - order.paid)
  return {
    status: captured >= order.total - CENT ? "completed" : "partially_captured",
    // Medusa shows a part payment with a part refund as fully refunded, unless
    // the collection asks for just what was taken.
    amount: refunded > 0 ? captured : order.total,
    captured,
    refunded,
    payments,
    difference: Math.abs(difference) > CENT ? difference : 0,
  }
}

export type FulfillmentPlan = {
  source: SaleorFulfillment
  canceled: boolean
  delivered: boolean
}

export type FulfillmentsPlan = {
  fulfillments: FulfillmentPlan[]
  collected: boolean
  /** Handed over per Saleor order line, never more than was ordered. */
  quantities: Map<string, number>
}

/**
 * Saleor doesn't record delivery. An order handed over in the store counts as
 * delivered; one that was sent counts as shipped.
 */
export function planFulfillments(
  order: Pick<SaleorOrder, "shippingName" | "lines">,
  history: SaleorOrderHistory
): FulfillmentsPlan {
  const collected =
    history.collectionPoint || /\bon[\s-]?site\b|pick[\s-]?up/i.test(order.shippingName ?? "")
  const fulfillments = history.fulfillments
    .filter((f) => f.lines.length && (f.status === "canceled" || HANDED_OVER.includes(f.status)))
    .map((source) => {
      const canceled = source.status === "canceled"
      return { source, canceled, delivered: collected && !canceled }
    })
  const ordered = new Map(order.lines.map((l) => [l.id, l.quantity]))
  const quantities = new Map<string, number>()
  for (const { source, canceled } of fulfillments) {
    for (const line of canceled ? [] : source.lines) {
      const total = (quantities.get(line.orderLineId) ?? 0) + line.quantity
      quantities.set(line.orderLineId, Math.min(total, ordered.get(line.orderLineId) ?? 0))
    }
  }
  return { fulfillments, collected, quantities }
}
