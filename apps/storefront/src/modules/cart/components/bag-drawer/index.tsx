"use client"

import { HttpTypes } from "@medusajs/types"
import Bag from "@modules/cart/components/bag"
import { usePathname } from "next/navigation"
import { MouseEvent, useCallback, useEffect, useState } from "react"

const OPEN_EVENT = "jpn:open-bag"

/** Opens the bag drawer from anywhere on the page. */
export const openBagDrawer = () => window.dispatchEvent(new Event(OPEN_EVENT))

/** The one bag drawer of a page. Mounted next to the header. */
export default function BagDrawer({
  cart,
}: {
  cart?: HttpTypes.StoreCart | null
}) {
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)
  const close = useCallback(() => setIsOpen(false), [])

  useEffect(() => {
    const open = () => setIsOpen(true)
    window.addEventListener(OPEN_EVENT, open)
    return () => window.removeEventListener(OPEN_EVENT, open)
  }, [])

  useEffect(close, [pathname, close])

  // A link to the current page changes no path, so close on the click too.
  const handleClick = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("a")) close()
  }

  return (
    <div className="contents" onClick={handleClick}>
      <Bag cart={cart} drawer={{ open: isOpen, onClose: close }} />
    </div>
  )
}
