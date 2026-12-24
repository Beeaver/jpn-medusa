"use client"

import {
  ActionResult,
  changeBagQuantity,
  checkBag,
  removeFromBag,
} from "@lib/data/bag"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getCheckoutStep, toStoreLines, toStoreTotals } from "@lib/util/bag"
import { getChannelLocale } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Cart1 } from "@xsite/ui-cart1"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useTransition } from "react"

type BagProps = {
  cart?: HttpTypes.StoreCart | null
  /** Current stock per variant, when it is known. */
  limits?: Record<string, number>
  /** Set when the bag can't be checked out as it is. */
  problem?: string
  drawer?: { open: boolean; onClose: () => void }
}

/** Bag contents, as a page or a drawer: maps a Medusa cart onto xsite cart1. */
export default function Bag({ cart, limits, problem, drawer }: BagProps) {
  const router = useRouter()
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()

  const [isUpdating, startUpdate] = useTransition()

  // Rejects with the message for the customer; the package shows it and allows
  // a retry. The transition ends when the new cart is on screen, so the buttons
  // stay locked until the quantities they work from are current.
  const run = (action: () => Promise<ActionResult>) =>
    new Promise<void>((resolve, reject) =>
      startUpdate(async () => {
        const { error } = await action().catch(() => ({
          error:
            "We couldn't reach the store. Check your connection and try again.",
        }))
        if (error) reject(new Error(error))
        else resolve()
      })
    )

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
      loading={isUpdating}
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
