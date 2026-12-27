"use client"

import Link from "next/link"
import { ComponentProps } from "react"

/** Links of the order list. Showing more orders keeps the place in the list. */
export default function OrderLink(props: ComponentProps<typeof Link>) {
  const isMore = String(props.href).includes("?show=")

  return (
    <Link
      {...props}
      scroll={!isMore}
      // Next.js ignores `scroll` when it reuses the prefetched list without
      // `?show=`, so this address gets a prefetch of its own.
      prefetch={isMore || undefined}
    />
  )
}
