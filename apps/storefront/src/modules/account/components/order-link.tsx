"use client"

import { useNudge } from "@lib/hooks/use-nudge"
import Link, { useLinkStatus } from "next/link"
import { ComponentProps } from "react"

/** Only links know from the inside whether their page is loading. */
function Nudge() {
  useNudge(useLinkStatus().pending)
  return null
}

/** Links of the order list. */
export default function OrderLink({
  children,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <Nudge />
    </Link>
  )
}
