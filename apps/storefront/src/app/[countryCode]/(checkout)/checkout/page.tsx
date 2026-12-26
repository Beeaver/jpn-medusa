import { retrieveCheckoutCart, retrieveLastOrder } from "@lib/data/checkout"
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
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Checkout | Jersey Pasal Nepal",
}

export default async function CheckoutPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ payment_error?: string }>
}) {
  const [
    { countryCode },
    { payment_error: paymentError },
    cart,
    customer,
    lastOrder,
  ] = await Promise.all([
    props.params,
    props.searchParams,
    retrieveCheckoutCart(),
    retrieveCustomer(),
    retrieveLastOrder(),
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
    <>
      {!customer && (
        <p className="mx-auto max-w-5xl px-4 pt-6 text-sm text-muted-foreground md:px-8">
          Ordered with us before?{" "}
          <LocalizedClientLink
            href="/sign-in?next=/checkout"
            className="font-semibold text-foreground underline underline-offset-4"
            data-testid="checkout-sign-in-link"
          >
            Sign in
          </LocalizedClientLink>{" "}
          and we&apos;ll fill this in for you.
        </p>
      )}
      <Checkout
        key={cart.id}
        cart={cart}
        start={getCheckoutStart(cart, !!paymentErrorMessage, lastOrder)}
        address={toNepalAddress(cart, customer)}
        shippingOptions={toShippingOptions(shippingOptions ?? [])}
        pickupIds={(shippingOptions ?? []).filter(isPickup).map(({ id }) => id)}
        paymentMethods={toPaymentMethods(providers ?? [])}
        paymentError={paymentErrorMessage}
      />
    </>
  )
}
