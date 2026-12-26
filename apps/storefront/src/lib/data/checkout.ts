"use server"

import { getChannel } from "@lib/channels"
import { sdk } from "@lib/config"
import { isEsewa } from "@lib/constants"
import { findBagProblem } from "@lib/util/bag"
import {
  getEsewaForm,
  findOfferedOption,
  hasStock,
  isPickup,
  LastOrder,
  toNepalAddress,
  toStoreAddress,
} from "@lib/util/checkout"
import { HttpTypes } from "@medusajs/types"
import type { CheckoutSelection, NepalAddress } from "@xsite/ui-checkout1"
import { getBagLimits } from "./bag"
import { initiatePaymentSession, setShippingMethod, updateCart } from "./cart"
import { getAuthHeaders, getCartId } from "./cookies"
import { listCartShippingMethods } from "./fulfillment"

/**
 * Checkout steps for the xsite checkout. Like the bag actions, they return the
 * message for the customer, because Next.js hides thrown ones in production.
 */
export type CheckoutResult = {
  error?: string
  cart?: HttpTypes.StoreCart
}

export type PlaceOrderResult = {
  error?: string
  /** eSewa's signed form, which the browser has to post. */
  esewa?: { url: string; fields: Record<string, string> }
}

const CHECKOUT_FIELDS =
  "*items, *region, *items.product, *items.variant, *items.thumbnail, +items.total, *promotions, *shipping_address, *shipping_methods, *payment_collection, *payment_collection.payment_sessions"

const NO_CART = "Your bag is empty or already ordered. Please reload the page."

const failed = (error: unknown, message: string) => {
  console.error(error)
  return { error: message }
}

/** The cart as the backend has it now. Checkout never works from the cache. */
export async function retrieveCheckoutCart(): Promise<HttpTypes.StoreCart | null> {
  const id = await getCartId()

  if (!id) {
    return null
  }

  return sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${id}`, {
      query: { fields: CHECKOUT_FIELDS },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)
}

async function requireCart() {
  const cart = await retrieveCheckoutCart()
  const isCompleted = !!(cart as { completed_at?: string } | null)?.completed_at

  return cart?.items?.length && !isCompleted ? cart : null
}

/** How the signed-in customer had their latest order delivered and paid. */
export async function retrieveLastOrder(): Promise<LastOrder | null> {
  const headers = await getAuthHeaders()

  if (!("authorization" in headers)) {
    return null
  }

  return sdk.client
    .fetch<{ orders: LastOrder[] }>("/store/orders", {
      query: {
        limit: 1,
        order: "-created_at",
        fields:
          "id,email,*shipping_address,*shipping_methods,*payment_collections.payments",
      },
      headers,
      cache: "no-store",
    })
    .then(({ orders }) => orders[0] ?? null)
    .catch(() => null)
}

/**
 * Fills in an untouched checkout like the customer's latest order, so that it
 * opens at the review. Without such an order, or if its delivery option is not
 * offered for this bag, checkout opens at its first step as usual.
 */
export async function prefillCheckout(): Promise<void> {
  try {
    await updateSendingShop()

    const order = await retrieveLastOrder()
    const last = order?.shipping_address
    const optionId = order?.shipping_methods?.at(-1)?.shipping_option_id
    if (!order || !last || !optionId) return

    const cart = await requireCart()
    if (
      !cart ||
      cart.shipping_address?.first_name ||
      cart.shipping_methods?.length
    ) {
      return
    }

    const options = await listCartShippingMethods(cart.id)
    const option = findOfferedOption(options ?? [], optionId)
    if (
      !option ||
      !last.first_name ||
      !last.phone ||
      !(last.address_1 || isPickup(option))
    ) {
      return
    }

    const { error } = await submitCheckoutAddress(
      toNepalAddress({ ...cart, shipping_address: last }, null, order.email)
    )
    if (!error) {
      await setShippingMethod({ cartId: cart.id, shippingMethodId: option.id })
    }
  } catch (error) {
    // Only a shortcut: the customer can still fill checkout in.
    console.error(error)
  }
}

/**
 * A bag that changed after its delivery was chosen may have to come from the
 * other shop. The customer keeps their choice, at the shop that has the stock.
 */
async function updateSendingShop() {
  const cart = await requireCart()
  const chosenId = cart?.shipping_methods?.at(-1)?.shipping_option_id
  if (!cart || !chosenId) return

  const options = await listCartShippingMethods(cart.id)
  const option = findOfferedOption(options ?? [], chosenId)
  if (option && option.id !== chosenId) {
    await setShippingMethod({ cartId: cart.id, shippingMethodId: option.id })
  }
}

export async function submitCheckoutAddress(
  address: NepalAddress
): Promise<CheckoutResult> {
  const email = address.email?.trim()
  const digits = address.phone.replace(/[\s()-]/g, "")

  if (!/^\+?\d{7,15}$/.test(digits)) {
    return { error: "Please enter a valid phone number." }
  }
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return { error: "Please enter a valid email address." }
  }

  try {
    const cart = await requireCart()
    if (!cart) return { error: NO_CART }

    const country = getChannel(cart.metadata?.channel as string)?.country
    const shippingAddress = toStoreAddress(
      address,
      country ?? cart.region?.countries?.[0]?.iso_2
    )

    await updateCart({
      email,
      shipping_address: shippingAddress,
      billing_address: shippingAddress,
    })
    return { cart: (await retrieveCheckoutCart()) ?? undefined }
  } catch (error) {
    return failed(error, "We couldn't save your address. Please try again.")
  }
}

export async function selectCheckoutShipping(
  optionId: string
): Promise<CheckoutResult> {
  try {
    const cart = await requireCart()
    if (!cart) return { error: NO_CART }

    await setShippingMethod({ cartId: cart.id, shippingMethodId: optionId })
    return { cart: (await retrieveCheckoutCart()) ?? undefined }
  } catch (error) {
    return failed(
      error,
      "We couldn't set that delivery option. Please try again or choose another."
    )
  }
}

/**
 * Starts a payment for the cart's current total. Every eSewa attempt gets its
 * own transaction, as eSewa does not reopen a cancelled one. The session keeps
 * the earlier ones, so a late payment on any of them is still found.
 */
async function startPayment(cart: HttpTypes.StoreCart, providerId: string) {
  if (!isEsewa(providerId)) {
    await initiatePaymentSession(cart, { provider_id: providerId })
    return
  }

  const previous = cart.payment_collection?.payment_sessions?.find((session) =>
    isEsewa(session.provider_id)
  )?.data as
    | {
        transaction_uuid?: string
        total_amount?: string
        previous_transactions?: unknown[]
      }
    | undefined

  await initiatePaymentSession(cart, {
    provider_id: providerId,
    data: {
      cart_id: cart.id,
      channel: cart.metadata?.channel,
      previous_transactions: [
        ...(previous?.transaction_uuid
          ? [
              {
                transaction_uuid: previous.transaction_uuid,
                total_amount: previous.total_amount,
              },
            ]
          : []),
        ...(previous?.previous_transactions ?? []),
      ],
    },
  })
}

export async function selectCheckoutPayment(
  providerId: string
): Promise<CheckoutResult> {
  try {
    const cart = await requireCart()
    if (!cart) return { error: NO_CART }

    await startPayment(cart, providerId)
    return {}
  } catch (error) {
    return failed(
      error,
      "We couldn't set that payment method. Please try again or choose another."
    )
  }
}

/**
 * Last check before an order: the cart on the backend must match what the
 * customer reviewed. Returns eSewa's form when they have to pay there first.
 * Otherwise the browser completes the order at /api/checkout/complete.
 */
export async function prepareOrder(
  selection: CheckoutSelection,
  reviewedTotal: number
): Promise<PlaceOrderResult> {
  try {
    let cart = await requireCart()
    if (!cart) return { error: NO_CART }

    const [limits, shippingOptions] = await Promise.all([
      getBagLimits(cart),
      listCartShippingMethods(cart.id),
    ])
    const problem = findBagProblem(cart, limits)
    if (problem) return { error: problem }

    const option = shippingOptions?.find((o) => o.id === selection.shippingId)
    const hasShipping =
      !!option &&
      hasStock(option) &&
      cart.shipping_methods?.some(
        (method) => method.shipping_option_id === option.id
      )
    const address = cart.shipping_address
    const hasAddress =
      !!address?.first_name &&
      !!address.phone &&
      !!cart.email &&
      // Only a pickup can do without a street.
      (!!address.address_1 || (!!option && isPickup(option)))
    if (!hasShipping || !hasAddress) {
      return {
        error: "Your delivery details changed. Please go back and check them.",
      }
    }
    if (cart.total !== reviewedTotal) {
      return {
        error: "Your total changed. Please reload and check your order.",
      }
    }

    const findSession = (current: HttpTypes.StoreCart) =>
      current.payment_collection?.payment_sessions?.find(
        (session) =>
          session.provider_id === selection.paymentId &&
          session.status === "pending" &&
          Number(session.amount) === current.total
      )

    if (!findSession(cart)) {
      await startPayment(cart, selection.paymentId)
      cart = (await retrieveCheckoutCart()) ?? cart
    }

    const session = findSession(cart)
    if (!session) {
      return { error: "Your payment isn't ready. Please choose it again." }
    }
    if (!isEsewa(session.provider_id)) {
      return {}
    }

    const esewa = getEsewaForm(session)
    return esewa
      ? { esewa }
      : { error: "eSewa isn't ready. Please choose it again." }
  } catch (error) {
    return failed(error, "We couldn't place your order. Please try again.")
  }
}
