"use client"

import { signout } from "@lib/data/customer"
import { LogOut } from "lucide-react"
import { useParams } from "next/navigation"
import { useTransition } from "react"

export default function SignOut({ className = "" }: { className?: string }) {
  const channel = useParams().countryCode as string
  const [isPending, startTransition] = useTransition()

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => {
        // The sign-in form replaces this page at the same address, which
        // keeps the scroll position.
        window.scrollTo(0, 0)
        startTransition(() => signout(channel))
      }}
      className={`flex min-h-12 items-center gap-3 text-sm hover:underline disabled:opacity-60 ${className}`}
      data-testid="logout-button"
    >
      <LogOut className="size-4" aria-hidden />
      {isPending ? "Signing out…" : "Sign out"}
    </button>
  )
}
