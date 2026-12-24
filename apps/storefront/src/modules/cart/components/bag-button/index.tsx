"use client"

import { openBagDrawer } from "@modules/cart/components/bag-drawer"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { ShoppingBag } from "lucide-react"
import { MouseEvent } from "react"

/** Header bag icon. Opens the drawer, or the bag page from the mobile menu. */
export default function BagButton({ count }: { count: number }) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const newTab =
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
    // The mobile menu is modal and would block a drawer opened from inside it.
    if (newTab || event.currentTarget.closest("[role=dialog]")) return
    event.preventDefault()
    openBagDrawer()
  }

  return (
    <LocalizedClientLink
      className="relative flex size-10 items-center justify-center hover:bg-muted"
      href="/cart"
      onClick={handleClick}
      aria-label={`Bag, ${count} ${count === 1 ? "item" : "items"}`}
      data-testid="nav-cart-link"
    >
      <ShoppingBag className="size-4" />
      {count > 0 && (
        <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[9px] font-medium text-primary-foreground">
          {count}
        </span>
      )}
    </LocalizedClientLink>
  )
}
