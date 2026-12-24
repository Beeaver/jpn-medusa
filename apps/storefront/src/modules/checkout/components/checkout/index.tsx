"use client"

import {
  CheckoutResult,
  prepareOrder,
  selectCheckoutPayment,
  selectCheckoutShipping,
  submitCheckoutAddress,
} from "@lib/data/checkout"
import { useLatestCart } from "@lib/hooks/use-latest-cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { toStoreLines, toStoreTotals } from "@lib/util/bag"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import {
  Checkout1,
  type CheckoutSelection,
  type NepalAddress,
  type PaymentMethod,
  type ShippingOption,
} from "@xsite/ui-checkout1"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"

type CheckoutProps = {
  cart: HttpTypes.StoreCart
  address: Partial<NepalAddress>
  shippingOptions: ShippingOption[]
  paymentMethods: PaymentMethod[]
  /** Why the customer came back from a payment without an order. */
  paymentError?: string
}

const OFFLINE =
  "We couldn't reach the store. Check your connection and try again."

/** eSewa takes over from here and sends the customer back to /api/esewa. */
function postForm({ url, fields }: { url: string; fields: object }) {
  const form = document.createElement("form")
  form.method = "POST"
  form.action = url

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input")
    input.type = "hidden"
    input.name = name
    input.value = String(value)
    form.appendChild(input)
  }

  document.body.appendChild(form)
  form.submit()
}

/** Checkout: maps a Medusa cart onto xsite checkout1 and runs its steps. */
export default function Checkout({
  cart: pageCart,
  address,
  shippingOptions,
  paymentMethods,
  paymentError,
}: CheckoutProps) {
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()
  const [cart, setCart] = useLatestCart(pageCart)
  const [error, setError] = useState(paymentError)
  const [isConfirmed, setIsConfirmed] = useState(false)
  const [isPaying, setIsPaying] = useState(false)

  // The browser's Back button can restore this page as it was when it left for
  // eSewa, with everything locked. Load it again to see where the order stands.
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener("pageshow", reload)
    return () => window.removeEventListener("pageshow", reload)
  }, [])

  // Rejects with the message for the customer; the package shows it and allows
  // a retry.
  const run = async (action: () => Promise<CheckoutResult>) => {
    setError(undefined)
    const result = await action().catch(
      (): CheckoutResult => ({ error: OFFLINE })
    )
    if (result.error) {
      throw new Error(result.error)
    }
    if (result.cart) {
      setCart(result.cart)
    }
  }

  const handlePlaceOrder = async (selection: CheckoutSelection) => {
    setError(undefined)
    const prepared = await prepareOrder(selection, cart.total).catch(() => ({
      error: OFFLINE,
      esewa: undefined,
    }))
    if (prepared.error) {
      throw new Error(prepared.error)
    }

    if (prepared.esewa) {
      setIsPaying(true)
      postForm(prepared.esewa)
      return
    }

    // The order exists only once the backend has answered with it.
    const order: { path?: string; error?: string } = await fetch(
      "/api/checkout/complete",
      { method: "POST" }
    )
      .then((response) => response.json())
      .catch(() => ({ error: OFFLINE }))

    if (!order.path) {
      throw new Error(order.error)
    }

    setIsConfirmed(true)
    window.location.assign(order.path)
  }

  return (
    <Checkout1
      title="Checkout"
      items={toStoreLines(cart, toPath)}
      totals={toStoreTotals(cart)}
      currency={cart.currency_code}
      locale={getChannelLocale(countryCode)}
      linkComponent={Link}
      address={address}
      requireEmail
      shippingOptions={shippingOptions}
      paymentMethods={paymentMethods}
      confirmed={isConfirmed}
      error={error}
      quantityLabel="Quantity"
      onSubmitAddress={(value) => run(() => submitCheckoutAddress(value))}
      onSelectShipping={(id) => run(() => selectCheckoutShipping(id))}
      onSelectPayment={(id) => run(() => selectCheckoutPayment(id))}
      onPlaceOrder={handlePlaceOrder}
      labels={{
        shippingAddress: "Address",
        delivery: "Delivery",
        payment: "Payment",
        review: "Review",
        name: "Full name",
        phone: "Phone",
        address: "Street address",
        city: "City",
        district: "District",
        email: "Email",
        back: "Back",
        next: "Continue",
        placeOrder: "Place order",
        pending: isPaying ? "Taking you to eSewa…" : "Please wait…",
        confirmed: "Your order is confirmed. Opening it now…",
        unavailable:
          "Nothing is available for this order right now. Please contact us.",
      }}
    />
  )
}
