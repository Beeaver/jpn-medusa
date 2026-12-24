"use client"

import {
  ActionResult,
  changeBagQuantity,
  checkBag,
  removeFromBag,
} from "@lib/data/bag"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import {
  findBagProblem,
  getCheckoutStep,
  toStoreLines,
  toStoreTotals,
} from "@lib/util/bag"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Cart1 } from "@xsite/ui-cart1"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useState } from "react"

type BagProps = {
  cart?: HttpTypes.StoreCart | null
  /** Current stock per variant, when it is known. */
  limits?: Record<string, number>
  drawer?: { open: boolean; onClose: () => void }
}

const REFRESH_AFTER_MS = 1000

/** Bag contents, as a page or a drawer: maps a Medusa cart onto xsite cart1. */
export default function Bag({ cart: pageCart, limits, drawer }: BagProps) {
  const router = useRouter()
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()

  // Shows the bag an action returned until the page itself has caught up.
  // Next.js sometimes leaves the page it refreshes after an action uncommitted,
  // so waiting for it alone could leave old quantities on screen.
  const [changed, setChanged] = useState<{
    cart: BagProps["cart"]
    from: BagProps["cart"]
  }>()
  const isPageBehind = !!changed && changed.from === pageCart
  const cart = isPageBehind ? changed.cart : pageCart
  const problem = cart && limits ? findBagProblem(cart, limits) : undefined

  useEffect(() => {
    if (!isPageBehind) return
    const timer = setTimeout(() => router.refresh(), REFRESH_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isPageBehind, changed, router])

  // Rejects with the message for the customer; the package shows it and allows
  // a retry.
  const run = async (action: () => Promise<ActionResult>) => {
    const result = await action().catch(
      (): ActionResult => ({
        error:
          "We couldn't reach the store. Check your connection and try again.",
      })
    )

    if (result.error) {
      throw new Error(result.error)
    }
    if (result.cart !== undefined) {
      setChanged({ cart: result.cart, from: pageCart })
    }
  }

  const handleCheckout = async () => {
    await run(checkBag)
    router.push(toPath(`/checkout?step=${getCheckoutStep(cart!)}`))
  }

  return (
    <Cart1
      {...(drawer ? { mode: "drawer", ...drawer } : { mode: "page" })}
      title="Your bag"
      items={toStoreLines(cart, toPath, limits)}
      totals={cart ? toStoreTotals(cart) : []}
      currency={cart?.currency_code ?? ""}
      locale={getChannelLocale(countryCode)}
      linkComponent={Link}
      error={problem}
      checkoutDisabled={!!problem}
      onQuantityChange={(id, quantity) =>
        run(() => changeBagQuantity(id, quantity))
      }
      onRemove={(id) => run(() => removeFromBag(id))}
      onCheckout={handleCheckout}
      labels={{
        remove: "Remove",
        decrease: "Decrease quantity of",
        increase: "Increase quantity of",
        checkout: "Go to checkout",
        empty: "Your bag is empty.",
        close: "Close bag",
        pending: "Updating your bag…",
      }}
    />
  )
}
