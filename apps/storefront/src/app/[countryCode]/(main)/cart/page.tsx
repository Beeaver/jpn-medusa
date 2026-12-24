import { getBagLimits } from "@lib/data/bag"
import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import { findBagProblem } from "@lib/util/bag"
import Bag from "@modules/cart/components/bag"
import DiscountCode from "@modules/checkout/components/discount-code"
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
  const hasItems = !!cart?.items?.length

  return (
    <div className="mx-auto w-full max-w-3xl py-6" data-testid="cart-container">
      <h1 className="sr-only">Your bag</h1>
      <Bag
        cart={cart}
        limits={limits}
        problem={cart ? findBagProblem(cart, limits) : undefined}
      />
      <div className="px-5 pb-10 text-sm md:px-8">
        {hasItems ? (
          <>
            <DiscountCode cart={cart} />
            {!customer && (
              <p className="text-muted-foreground">
                Already have an account?{" "}
                <LocalizedClientLink
                  href="/account"
                  className="text-foreground underline underline-offset-4"
                >
                  Sign in
                </LocalizedClientLink>
              </p>
            )}
          </>
        ) : (
          <LocalizedClientLink
            href="/store"
            className="font-semibold underline underline-offset-4"
          >
            Shop all products
          </LocalizedClientLink>
        )}
      </div>
    </div>
  )
}
