import { getBagLimits } from "@lib/data/bag"
import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import Bag from "@modules/cart/components/bag"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Your bag | Jersey Pasal Nepal",
  description: "View your bag",
}

export default async function Cart() {
  const [cart, customer] = await Promise.all([
    retrieveCart(),
    retrieveCustomer(),
  ])
  // Without stock figures the bag still works: checkout checks them again.
  const limits = cart ? await getBagLimits(cart).catch(() => ({})) : {}

  return (
    <div className="mx-auto w-full max-w-3xl py-6" data-testid="cart-container">
      <Bag cart={cart} limits={limits} />
      {!!cart?.items?.length && !customer && (
        <p className="px-5 pb-10 text-sm text-muted-foreground md:px-8">
          Already have an account?{" "}
          <LocalizedClientLink
            href="/account"
            className="text-foreground underline underline-offset-4"
          >
            Sign in
          </LocalizedClientLink>
        </p>
      )}
    </div>
  )
}
