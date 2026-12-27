"use client"

import { useNudge } from "@lib/hooks/use-nudge"
import Link, { useLinkStatus } from "next/link"
import { ComponentProps } from "react"

/** Only links know from the inside whether their page is loading. */
function Nudge() {
  useNudge(useLinkStatus().pending)
  return null
}

/** Links of the order list. Showing more orders keeps the place in the list. */
export default function OrderLink({
  children,
  ...props
}: ComponentProps<typeof Link>) {
  const isMore = String(props.href).includes("?show=")

  return (
    <Link
      {...props}
      scroll={!isMore}
      // Next.js ignores `scroll` when it reuses the prefetched list without
      // `?show=`, so this address gets a prefetch of its own.
      prefetch={isMore || undefined}
    >
      {children}
      <Nudge />
    </Link>
  )
}
