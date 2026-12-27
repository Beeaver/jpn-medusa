import { isEsewa, isManual } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import type {
  CheckoutStep,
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
 * Where checkout opens: at the first step that still needs the customer, with
 * their earlier choices selected.
 */
export function getCheckoutStart(
  cart: HttpTypes.StoreCart,
  hasPaymentError: boolean,
  lastOrder: LastOrder | null
): {
  initialStep: CheckoutStep
  initialShippingId?: string
  initialPaymentId?: string
} {
  const paymentId = cart.payment_collection?.payment_sessions?.[0]?.provider_id
  // eSewa does not reopen a transaction, and this one may have been used
  // already. Choosing the payment again starts a new one.
  const mustPickPayment = hasPaymentError || isEsewa(paymentId)

  return {
    // An address the cart doesn't have yet is only a suggestion to confirm.
    initialStep: !cart.shipping_address?.first_name
      ? "address"
      : mustPickPayment
      ? "payment"
      : "review",
    initialShippingId:
      cart.shipping_methods?.at(-1)?.shipping_option_id ?? undefined,
    // No payment is started yet for the one used last time. Placing the order
    // starts it.
    initialPaymentId:
      paymentId ??
      lastOrder?.payment_collections?.[0]?.payments?.[0]?.provider_id,
  }
}

/** Delivery and pickup options that have stock for this bag. */
export function toShippingOptions(
  options: HttpTypes.StoreCartShippingOption[]
): ShippingOption[] {
  return options
    .filter(
      (option) =>
        !(option as { insufficient_inventory?: boolean }).insufficient_inventory
    )
    .map((option) => ({
      id: option.id,
      name: option.name,
      amount: option.amount ?? 0,
      description: option.type?.description,
    }))
    .sort((a, b) => Number(a.amount === 0) - Number(b.amount === 0))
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

/** Reasons the eSewa return routes put in ?payment_error=. */
export const PAYMENT_ERRORS: Record<string, string> = {
  esewa_cancelled:
    "The eSewa payment was cancelled. You can try again or choose another payment method.",
  esewa_not_complete: "eSewa did not complete the payment. Please try again.",
  esewa_bad_response:
    "We could not read eSewa's response. If money left your account, contact us before paying again.",
  esewa_not_verified:
    "We could not confirm the eSewa payment yet. If money left your account, contact us before paying again.",
}
