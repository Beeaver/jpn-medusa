"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { openBagDrawer } from "@modules/cart/components/bag-drawer"
import { FloatingChat } from "@xsite/atom-floating-chat"
import { MobileBottomBar } from "@xsite/atom-mobile-bottom-bar"
import {
  House,
  LayoutGrid,
  MessageCircle,
  ShoppingBag,
  User,
} from "lucide-react"
import { useParams, usePathname } from "next/navigation"
import { ComponentProps } from "react"

const NewTabLink = (props: ComponentProps<"a">) => (
  <a {...props} target="_blank" rel="noreferrer" />
)

/** Bottom bar on phones, and the WhatsApp button. */
export default function QuickAccess({ itemCount }: { itemCount: number }) {
  const { countryCode } = useParams()
  const pathname = usePathname()
  const toPath = useLocalizedPath()
  const { whatsapp } = getSiteContent(countryCode)

  const link = (
    id: string,
    label: string,
    path: string,
    Icon: typeof House
  ) => {
    const href = toPath(path)
    return {
      id,
      label,
      href,
      icon: <Icon className="size-5" />,
      active:
        pathname === href || (path !== "/" && pathname.startsWith(`${href}/`)),
    }
  }

  return (
    <>
      <MobileBottomBar
        items={[
          link("home", "Home", "/", House),
          link("categories", "Categories", "/categories", LayoutGrid),
          {
            id: "bag",
            label: "Bag",
            icon: <ShoppingBag className="size-5" />,
            badge: itemCount || undefined,
            onClick: openBagDrawer,
          },
          link("account", "Account", "/account", User),
        ]}
      />
      {/* Keeps the end of the page clear of the bar and the chat button. */}
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] bg-foreground md:h-16 min-[1440px]:hidden" />
      {whatsapp && (
        <FloatingChat
          href={whatsapp}
          label="Chat with us on WhatsApp"
          icon={<MessageCircle className="size-6" />}
          linkComponent={NewTabLink}
        />
      )}
    </>
  )
}
