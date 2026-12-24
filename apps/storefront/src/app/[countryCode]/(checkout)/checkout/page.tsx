import { retrieveCheckoutCart } from "@lib/data/checkout"
import { retrieveCustomer } from "@lib/data/customer"
import { listCartShippingMethods } from "@lib/data/fulfillment"
import { listCartPaymentMethods } from "@lib/data/payment"
import {
  getCheckoutStart,
  isPickup,
  PAYMENT_ERRORS,
  toNepalAddress,
  toPaymentMethods,
  toShippingOptions,
} from "@lib/util/checkout"
import { localizedPath } from "@lib/util/localized-path"
import Checkout from "@modules/checkout/components/checkout"
import { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Checkout | Jersey Pasal Nepal",
}

export default async function CheckoutPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ payment_error?: string }>
}) {
  const [{ countryCode }, { payment_error: paymentError }, cart, customer] =
    await Promise.all([
      props.params,
      props.searchParams,
      retrieveCheckoutCart(),
      retrieveCustomer(),
    ])

  // Paid on eSewa and completed by the backend while the customer was away.
  if ((cart as { completed_at?: string } | null)?.completed_at) {
    redirect("/api/checkout/complete")
  }
  if (!cart?.items?.length) {
    redirect(localizedPath(countryCode, "/cart"))
  }

  const [shippingOptions, providers] = await Promise.all([
    listCartShippingMethods(cart.id),
    listCartPaymentMethods(cart.region_id ?? ""),
  ])

  const paymentErrorMessage = PAYMENT_ERRORS[paymentError ?? ""]

  return (
    <Checkout
      key={cart.id}
      cart={cart}
      start={getCheckoutStart(cart, !!paymentErrorMessage)}
      address={toNepalAddress(cart, customer)}
      shippingOptions={toShippingOptions(shippingOptions ?? [])}
      pickupIds={(shippingOptions ?? []).filter(isPickup).map(({ id }) => id)}
      paymentMethods={toPaymentMethods(providers ?? [])}
      paymentError={paymentErrorMessage}
    />
  )
}
