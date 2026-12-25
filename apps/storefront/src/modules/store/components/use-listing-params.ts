"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useReducer, useState } from "react"

/**
 * The filters in the address. Changes show at once in the controls, while the
 * products for them load.
 */
export function useListingParams() {
  const router = useRouter()
  const pathname = usePathname()
  const current = useSearchParams().toString()
  const [query, setQuery] = useState(current)
  const [address, setAddress] = useState(current)

  // Once the address changes, by a filter or by the back button, it decides.
  if (address !== current) {
    setAddress(current)
    setQuery(current)
  }

  const isPending = query !== current
  const [, nudge] = useReducer((n: number) => n + 1, 0)

  // Now and then the router has loaded the products but never shows them, until
  // the next update of the page. While waiting, this gives it one.
  useEffect(() => {
    if (!isPending) return

    const timer = setInterval(nudge, 400)
    return () => clearInterval(timer)
  }, [isPending])

  const update = (change: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(query)
    change(params)
    params.delete("page")
    const next = params.toString()

    setQuery(next)
    router.push(next ? `${pathname}?${next}` : pathname, { scroll: false })
  }

  return { params: new URLSearchParams(query), update, isPending }
}
