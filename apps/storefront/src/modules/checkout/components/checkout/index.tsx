"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import {
  CheckoutResult,
  prepareOrder,
  selectCheckoutPayment,
  selectCheckoutShipping,
  submitCheckoutAddress,
} from "@lib/data/checkout"
import { useLatestCart } from "@lib/hooks/use-latest-cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { toCheckoutLines, toStoreTotals } from "@lib/util/bag"
import type { getCheckoutChoices } from "@lib/util/checkout"
import { getDistricts } from "@lib/util/districts"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import DiscountCode from "@modules/checkout/components/discount-code"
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
  /** The delivery and payment to open with. */
  choices: ReturnType<typeof getCheckoutChoices>
  shippingOptions: ShippingOption[]
  /** Options the customer collects, which need no street address. */
  pickupIds: string[]
  paymentMethods: PaymentMethod[]
  /** Why the customer came back from a payment without an order. */
  paymentError?: string
}

const PICKUP_FIELDS = ["name", "phone", "email"] as const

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

/** Checkout: maps a Medusa cart onto xsite checkout1 and places the order. */
export default function Checkout({
  cart: pageCart,
  address,
  choices,
  shippingOptions,
  pickupIds,
  paymentMethods,
  paymentError,
}: CheckoutProps) {
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()
  const [cart, setCart] = useLatestCart(pageCart)
  const [error, setError] = useState(paymentError)
  const [isConfirmed, setIsConfirmed] = useState(false)
  const [shippingId, setShippingId] = useState(choices.initialShippingId)
  const isPickup = pickupIds.includes(shippingId ?? "")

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
      (): CheckoutResult => ({ error: OFFLINE_ERROR })
    )
    if (result.error) {
      throw new Error(result.error)
    }
    if (result.cart) {
      setCart(result.cart)
    }
  }

  const handleSelectShipping = async (id: string) => {
    await run(() => selectCheckoutShipping(id))
    setShippingId(id)
  }

  const handlePlaceOrder = async (selection: CheckoutSelection) => {
    setError(undefined)
    const prepared = await prepareOrder(selection, cart.total).catch(() => ({
      error: OFFLINE_ERROR,
      esewa: undefined,
    }))
    if (prepared.error) {
      throw new Error(prepared.error)
    }

    if (prepared.esewa) {
      postForm(prepared.esewa)
      return
    }

    // The order exists only once the backend has answered with it.
    const order: { path?: string; error?: string } = await fetch(
      "/api/checkout/complete",
      { method: "POST" }
    )
      .then((response) => response.json())
      .catch(() => ({ error: OFFLINE_ERROR }))

    if (!order.path) {
      throw new Error(order.error)
    }

    setIsConfirmed(true)
    window.location.assign(order.path)
  }

  return (
    <Checkout1
      title="Checkout"
      items={toCheckoutLines(cart, toPath)}
      totals={toStoreTotals(cart)}
      currency={cart.currency_code}
      locale={getChannelLocale(countryCode)}
      linkComponent={Link}
      address={address}
      requireEmail
      layout="single"
      {...choices}
      requiredFields={isPickup ? PICKUP_FIELDS : undefined}
      addressFields={isPickup ? PICKUP_FIELDS : undefined}
      districtOptions={getDistricts(countryCode)}
      summaryFooter={
        <div className="py-3 text-sm">
          <DiscountCode cart={cart} />
        </div>
      }
      shippingOptions={shippingOptions}
      paymentMethods={paymentMethods}
      confirmed={isConfirmed}
      error={error}
      quantityLabel="Quantity"
      onSubmitAddress={(value) => run(() => submitCheckoutAddress(value))}
      onSelectShipping={handleSelectShipping}
      onSelectPayment={(id) => run(() => selectCheckoutPayment(id))}
      onPlaceOrder={handlePlaceOrder}
      labels={{
        shippingAddress: isPickup ? "Contact" : "Address",
        delivery: "Delivery",
        deliveryRequired: "Choose how you want to get your order.",
        payment: "Payment",
        paymentRequired: "Choose how you want to pay.",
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
        pending: "Please wait…",
        pendingMessage: "Taking you to eSewa…",
        confirmed: "Your order is confirmed. Opening it now…",
        unavailable:
          "Nothing is available for this order right now. Please contact us.",
      }}
    />
  )
}
