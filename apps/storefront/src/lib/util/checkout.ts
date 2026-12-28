import { isEsewa, isManual } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import type {
  NepalAddress,
  PaymentMethod,
  ShippingOption,
} from "@xsite/ui-checkout1"

/** Adapters between Medusa and the xsite checkout. */

/** The forms have one name field; Medusa stores a first and a last name. */
export function splitName(name: string) {
  const [first_name, ...rest] = name.trim().split(/\s+/)

  return { first_name, last_name: rest.join(" ") }
}

export function toStoreAddress(address: NepalAddress, country?: string) {
  return {
    ...splitName(address.name),
    phone: address.phone.trim(),
    address_1: address.address.trim(),
    city: address.city.trim(),
    province: address.district.trim(),
    country_code: country,
  }
}

/** The parts of a customer's latest order that their next checkout repeats. */
export type LastOrder = Pick<
  HttpTypes.StoreOrder,
  "email" | "shipping_address" | "shipping_methods" | "payment_collections"
>

/** What the customer entered before, or their saved address. */
export function toNepalAddress(
  cart: HttpTypes.StoreCart,
  customer: HttpTypes.StoreCustomer | null,
  email: string | null | undefined = customer?.email
): NepalAddress {
  // Pickup orders have a name but no street.
  const saved = cart.shipping_address?.first_name
    ? cart.shipping_address
    : customer?.addresses?.find((a) => a.is_default_shipping) ??
      customer?.addresses?.[0]

  return {
    name:
      [
        saved?.first_name ?? customer?.first_name,
        saved?.last_name ?? customer?.last_name,
      ]
        .filter(Boolean)
        .join(" ") || "",
    phone: saved?.phone ?? customer?.phone ?? "",
    address: saved?.address_1 ?? "",
    city: saved?.city ?? "",
    district: saved?.province ?? "",
    email: cart.email ?? email ?? "",
  }
}

export function isPickup(option: HttpTypes.StoreCartShippingOption) {
  const { service_zone: zone } = option as {
    // Returned by the API, but missing in the SDK's type.
    service_zone?: { fulfillment_set?: { type?: string } }
  }
  return zone?.fulfillment_set?.type === "pickup"
}

/**
 * The delivery and payment to open checkout with: what the customer chose for
 * this bag, or the payment of their latest order.
 */
export function getCheckoutChoices(
  cart: HttpTypes.StoreCart,
  lastOrder: LastOrder | null
): { initialShippingId?: string; initialPaymentId?: string } {
  return {
    initialShippingId:
      cart.shipping_methods?.at(-1)?.shipping_option_id ?? undefined,
    initialPaymentId:
      cart.payment_collection?.payment_sessions?.[0]?.provider_id ??
      lastOrder?.payment_collections?.[0]?.payments?.[0]?.provider_id,
  }
}

/** Whether the option's shop has the whole bag in stock. */
export function hasStock(option: HttpTypes.StoreCartShippingOption) {
  return !(option as { insufficient_inventory?: boolean })
    .insufficient_inventory
}

/** Whether two options differ only in the shop that sends the order. */
function isSameOption(
  a: HttpTypes.StoreCartShippingOption,
  b: HttpTypes.StoreCartShippingOption
) {
  return a.id === b.id || (!!a.type?.code && a.type.code === b.type?.code)
}

/**
 * Delivery and pickup options that have stock for this bag. Every shop has its
 * own "Inside Valley", so of those that can send the bag, the oldest is used.
 */
function getOfferedOptions(
  options: HttpTypes.StoreCartShippingOption[]
): HttpTypes.StoreCartShippingOption[] {
  const inStock = options
    .filter(hasStock)
    // Medusa's ids sort by creation time.
    .sort((a, b) => (a.id < b.id ? -1 : 1))

  return inStock.filter(
    (option, index) =>
      inStock.findIndex((other) => isSameOption(option, other)) === index
  )
}

/** An earlier choice as this bag offers it, maybe sent by another shop. */
export function findOfferedOption(
  options: HttpTypes.StoreCartShippingOption[],
  id: string
) {
  const chosen = options.find((option) => option.id === id)

  return (
    chosen &&
    getOfferedOptions(options).find((option) => isSameOption(chosen, option))
  )
}

export function toShippingOptions(
  options: HttpTypes.StoreCartShippingOption[]
): ShippingOption[] {
  return getOfferedOptions(options)
    .map((option) => ({
      id: option.id,
      name: option.name,
      amount: option.amount ?? 0,
      description: option.type?.description,
    }))
    .sort(
      (a, b) =>
        // Cheapest first, but pickups last.
        Number(a.amount === 0) - Number(b.amount === 0) || a.amount - b.amount
    )
}

export function toPaymentMethods(
  providers: HttpTypes.StorePaymentProvider[]
): PaymentMethod[] {
  return providers.flatMap(({ id }) => {
    if (isEsewa(id)) {
      return {
        id,
        name: "eSewa",
        description: "You pay on eSewa's site, then come back here.",
      }
    }
    if (isManual(id)) {
      return {
        id,
        name: "Cash on delivery or pickup",
        description: "Pay in cash when you receive your order.",
      }
    }
    // Checkout has no form for other providers, such as cards.
    return []
  })
}

export function getEsewaForm(session: HttpTypes.StorePaymentSession) {
  const { form_url: url, form_fields: fields } = session.data ?? {}

  return typeof url === "string" && fields
    ? { url, fields: fields as Record<string, string> }
    : undefined
}

/**
 * What the backend found for a cart's eSewa payments. `short` and `failed` are
 * paid without an order; the shop is told about both.
 */
export type EsewaStatus = "none" | "ordered" | "short" | "failed" | "unknown"

/** Reasons the eSewa return routes put in ?payment_error=. */
export const PAYMENT_ERRORS: Record<string, string> = {
  esewa_cancelled:
    "The eSewa payment was cancelled. You can try again or choose another payment method.",
  esewa_none:
    "eSewa did not complete the payment. You can try again or choose another payment method.",
  esewa_unknown:
    "We couldn't confirm your eSewa payment yet. If money left your account, please don't pay again: we keep checking and place your order as soon as eSewa confirms it.",
  esewa_short:
    "Your eSewa payment arrived, but your bag costs more now. Please contact us to complete the order or get your money back.",
  esewa_failed:
    "Your eSewa payment arrived, but we couldn't place the order. Please don't pay again. We know about it, and you can contact us about your order.",
}
