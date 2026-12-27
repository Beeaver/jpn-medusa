"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { House, MapPin, Package, User } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import SignOut from "../sign-out"

const PAGES = [
  { path: "/account", label: "Overview", Icon: House },
  { path: "/account/orders", label: "Orders", Icon: Package },
  { path: "/account/addresses", label: "Addresses", Icon: MapPin },
  { path: "/account/profile", label: "Profile", Icon: User },
]

/** Tabs across the top on small screens, a list at the side on large ones. */
export default function AccountNav() {
  const pathname = usePathname()
  const toPath = useLocalizedPath()

  return (
    <nav aria-label="Account" data-testid="account-nav">
      <ul className="flex border-b border-border small:flex-col small:border-b-0">
        {PAGES.map(({ path, label, Icon }) => {
          const href = toPath(path)
          const isActive =
            pathname === href ||
            (path !== "/account" && pathname.startsWith(`${href}/`))

          return (
            <li key={path} className="flex-1">
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`-mb-px flex min-h-12 items-center justify-center gap-3 border-b-2 text-sm small:mb-0 small:justify-start small:border-b-0 small:border-l-2 small:px-4 ${
                  isActive
                    ? "border-primary font-semibold"
                    : "border-transparent text-muted-foreground hover:text-foreground small:border-border"
                }`}
              >
                <Icon className="hidden size-4 sm:block" aria-hidden />
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
      <SignOut className="mt-4 hidden px-4 small:flex" />
    </nav>
  )
}
