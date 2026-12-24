"use client"

import { HttpTypes } from "@medusajs/types"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

const REFRESH_AFTER_MS = 1000

/**
 * The cart to show, and a setter for the cart a server action returned. The
 * returned cart is used until the page itself has caught up: Next.js sometimes
 * leaves the page it refreshes after an action uncommitted, so waiting for it
 * alone could leave old quantities and totals on screen.
 */
export function useLatestCart<T extends HttpTypes.StoreCart | null | undefined>(
  pageCart: T
) {
  const router = useRouter()
  const [changed, setChanged] = useState<{ cart: T; from: T }>()
  const isPageBehind = !!changed && changed.from === pageCart

  useEffect(() => {
    if (!isPageBehind) return
    const timer = setTimeout(() => router.refresh(), REFRESH_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isPageBehind, changed, router])

  return [
    isPageBehind ? changed.cart : pageCart,
    (cart: T) => setChanged({ cart, from: pageCart }),
  ] as const
}
