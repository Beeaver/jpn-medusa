"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import {
  ActionResult,
  changeBagQuantity,
  checkBag,
  removeFromBag,
} from "@lib/data/bag"
import { useLatestCart } from "@lib/hooks/use-latest-cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { findBagProblem, toStoreLines, toStoreTotals } from "@lib/util/bag"
import { getTeamOrderId } from "@lib/util/team"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import DiscountCode from "@modules/checkout/components/discount-code"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Cart1 } from "@xsite/ui-cart1"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"

type BagProps = {
  cart?: HttpTypes.StoreCart | null
  /** Current stock per variant, when it is known. */
  limits?: Record<string, number>
  drawer?: { open: boolean; onClose: () => void }
  isLoading?: boolean
}

/** Bag contents, as a page or a drawer: maps a Medusa cart onto xsite cart1. */
export default function Bag({
  cart: pageCart,
  limits,
  drawer,
  isLoading,
}: BagProps) {
  const router = useRouter()
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()

  const [cart, setCart] = useLatestCart(pageCart)
  const problem = cart && limits ? findBagProblem(cart, limits) : undefined

  // Rejects with the message for the customer; the package shows it and allows
  // a retry.
  const run = async (action: () => Promise<ActionResult>) => {
    const result = await action().catch(
      (): ActionResult => ({
        error: OFFLINE_ERROR,
      })
    )

    if (result.error) {
      throw new Error(result.error)
    }
    if (result.cart !== undefined) {
      setCart(result.cart)
    }
  }

  const handleQuantityChange = async (id: string, quantity: number) => {
    if (getTeamOrderId(cart?.items?.find((item) => item.id === id))) {
      throw new Error(
        "This is part of a team order. Choose its name to change the players or quantity."
      )
    }
    await run(() => changeBagQuantity(id, quantity))
  }

  const handleCheckout = async () => {
    await run(checkBag)
    router.push(toPath("/checkout"))
  }

  return (
    <Cart1
      {...(drawer ? { mode: "drawer", ...drawer } : { mode: "page" })}
      title="Your bag"
      headingLevel={drawer ? 2 : 1}
      items={toStoreLines(cart, toPath, limits)}
      totals={cart ? toStoreTotals(cart) : []}
      currency={cart?.currency_code ?? ""}
      locale={getChannelLocale(countryCode)}
      linkComponent={Link}
      loading={isLoading}
      error={problem}
      emptyAction={
        <LocalizedClientLink
          href="/products"
          className="font-semibold underline underline-offset-4"
        >
          Shop all products
        </LocalizedClientLink>
      }
      footer={
        <div className="mt-4 text-sm">
          {drawer ? (
            <LocalizedClientLink
              href="/cart"
              className="underline underline-offset-4"
            >
              View bag
            </LocalizedClientLink>
          ) : (
            cart && <DiscountCode cart={cart} />
          )}
        </div>
      }
      checkoutDisabled={!!problem}
      onQuantityChange={handleQuantityChange}
      onRemove={(id) => run(() => removeFromBag(id))}
      onCheckout={handleCheckout}
      labels={{
        remove: "Remove",
        decrease: "Decrease quantity of",
        increase: "Increase quantity of",
        checkout: "Go to checkout",
        empty: "Your bag is empty.",
        close: "Close bag",
        pending: isLoading ? "Loading your bag…" : "Updating your bag…",
      }}
    />
  )
}
