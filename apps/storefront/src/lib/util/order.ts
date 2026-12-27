import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"

/** How orders read to customers, those imported from Saleor included. */

const PAYMENT_NAMES: Record<string, string> = {
  pp_system_default: "Cash on delivery or pickup",
  pp_esewa_esewa: "eSewa",
  // Imported from Saleor. See the backend's saleor-payments module.
  pp_cash_saleor: "Cash",
  pp_phonepay_saleor: "PhonePay",
  "pp_cash-and-phonepay_saleor": "Cash and PhonePay",
  pp_bank_saleor: "Bank",
  pp_esewa_saleor: "eSewa",
  pp_mixed_saleor: "Several methods",
}

export type OrderStatus = {
  label: string
  /** Active orders still have something to come. */
  isActive: boolean
}

/** Dates as they were in Nepal, wherever the page is rendered. */
export const formatOrderDate = (date: string | Date) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  }).format(new Date(date))

/** Orders collected at a shop have a name but no street. */
export const isPickupOrder = (order: HttpTypes.StoreOrder) =>
  !order.shipping_address?.address_1 ||
  /pick[\s-]?up/i.test(order.shipping_methods?.[0]?.name ?? "")

export function getOrderStatus(order: HttpTypes.StoreOrder): OrderStatus {
  const isPickup = isPickupOrder(order)

  if (order.status === "canceled") {
    return { label: "Cancelled", isActive: false }
  }

  switch (order.fulfillment_status) {
    case "delivered":
      return { label: isPickup ? "Collected" : "Delivered", isActive: false }
    case "partially_delivered":
      return {
        label: isPickup ? "Partly collected" : "Partly delivered",
        isActive: true,
      }
    // Saleor didn't record delivery, so its finished orders end here.
    case "shipped":
      return { label: "Shipped", isActive: order.status !== "completed" }
    case "partially_shipped":
      return { label: "Partly shipped", isActive: true }
    case "fulfilled":
    case "partially_fulfilled":
      return {
        label:
          order.fulfillment_status === "partially_fulfilled"
            ? "Partly packed"
            : isPickup
            ? "Ready to collect"
            : "Packed",
        isActive: true,
      }
    default:
      return order.status === "completed"
        ? { label: "Completed", isActive: false }
        : { label: "Order received", isActive: true }
  }
}

/** What has happened to the order so far, oldest first. */
export function getOrderEvents(order: HttpTypes.StoreOrder) {
  const isPickup = isPickupOrder(order)
  const events = (order.fulfillments ?? [])
    .filter((fulfillment) => !fulfillment.canceled_at)
    .flatMap(({ packed_at, shipped_at, delivered_at }) => [
      { label: isPickup ? "Ready to collect" : "Packed", at: packed_at },
      { label: "Shipped", at: shipped_at },
      { label: isPickup ? "Collected" : "Delivered", at: delivered_at },
    ])
    .flatMap(({ label, at }) => (at ? [{ label, at: String(at) }] : []))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    // Imported orders were packed and sent, or collected, in one go.
    .filter((event, index, all) => event.at !== all[index + 1]?.at)

  return [
    { label: "Order placed", at: String(order.created_at) },
    ...events,
    ...(order.status === "canceled"
      ? [
          {
            label: "Cancelled",
            at: (order as { canceled_at?: string }).canceled_at,
          },
        ]
      : []),
  ]
}

/** How the order was paid, and what is still to pay. */
export function getOrderPayment(order: HttpTypes.StoreOrder) {
  const collection = order.payment_collections?.at(-1)
  const names = (order.payment_collections ?? [])
    .flatMap(({ payments }) => payments ?? [])
    .flatMap(({ provider_id }) => PAYMENT_NAMES[provider_id] ?? [])
  const format = (amount: number) =>
    convertToLocale({ amount, currency_code: order.currency_code })

  return {
    method: Array.from(new Set(names)).join(", ") || undefined,
    status: getPaymentStatus(
      order,
      Number(collection?.captured_amount),
      format
    ),
  }
}

function getPaymentStatus(
  order: HttpTypes.StoreOrder,
  paid: number,
  format: (amount: number) => string
): string | undefined {
  switch (order.payment_status) {
    case "captured":
      return "Paid"
    case "refunded":
      return "Refunded"
    case "partially_refunded":
      return "Partly refunded"
  }
  // Nothing is asked for an order that is over.
  if (order.status === "canceled" || order.status === "completed") {
    return
  }
  return order.payment_status === "partially_captured" && paid > 0
    ? `${format(paid)} paid, ${format(order.total - paid)} to pay`
    : `${format(order.total)} to pay`
}

export const countItems = (order: HttpTypes.StoreOrder) => {
  const count =
    order.items?.reduce((sum, { quantity }) => sum + quantity, 0) ?? 0
  return `${count} ${count === 1 ? "item" : "items"}`
}
