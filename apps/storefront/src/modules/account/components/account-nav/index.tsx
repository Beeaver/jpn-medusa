"use client"

import { signout } from "@lib/data/customer"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { AccountNav as Nav } from "@xsite/ui-account1"
import { House, LogOut, MapPin, Package, User } from "lucide-react"
import Link from "next/link"
import { useParams, usePathname } from "next/navigation"
import { useTransition } from "react"

const PAGES = [
  { path: "/account", label: "Overview", Icon: House },
  { path: "/account/orders", label: "Orders", Icon: Package },
  { path: "/account/addresses", label: "Addresses", Icon: MapPin },
  { path: "/account/profile", label: "Profile", Icon: User },
]

export default function AccountNav() {
  const channel = useParams().countryCode as string
  const pathname = usePathname()
  const toPath = useLocalizedPath()
  const [isSigningOut, startTransition] = useTransition()

  return (
    <Nav
      items={PAGES.map(({ path, label, Icon }) => {
        const href = toPath(path)

        return {
          label,
          href,
          icon: <Icon className="size-4" />,
          active:
            pathname === href ||
            (path !== "/account" && pathname.startsWith(`${href}/`)),
        }
      })}
      linkComponent={Link}
      onSignOut={() => {
        // The sign-in form replaces this page at the same address, which
        // keeps the scroll position.
        window.scrollTo(0, 0)
        startTransition(() => signout(channel))
      }}
      signOutIcon={<LogOut className="size-4" />}
      signingOut={isSigningOut}
      labels={{ signOut: isSigningOut ? "Signing out…" : "Sign out" }}
    />
  )
}
