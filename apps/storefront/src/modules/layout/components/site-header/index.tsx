"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { getBaseURL } from "@lib/util/env"
import { toMedia } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Header14, type NavigationItem } from "@xsite/ui-header14"
import { useParams, useRouter } from "next/navigation"
import { MouseEvent, ReactNode, useMemo } from "react"

type NavParent = NavigationItem["parent"]

// The package lets these labels wrap, so join them with non-breaking spaces.
const noWrap = (text: string) => text.replace(/ /g, "\u00a0")

/** Site header, from the xsite Sports package. */
export default function SiteHeader({
  categories,
  cartAction,
}: {
  categories: HttpTypes.StoreProductCategory[]
  cartAction: ReactNode
}) {
  const router = useRouter()
  const toPath = useLocalizedPath()
  const { phone } = getSiteContent(useParams().countryCode)

  // The package links the logo to "/", which always opens the default channel.
  // Keep the visitor in the channel they are browsing.
  const handleClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as HTMLElement).closest("a")
    if (link?.getAttribute("href") !== "/") return
    event.preventDefault()
    router.push(toPath("/"))
  }

  const navigation = useMemo(() => {
    const item = (
      id: string,
      title: string,
      path: string,
      order: number,
      parent: NavParent = null
    ): NavigationItem => ({
      documentId: id,
      title,
      type: "WRAPPER",
      path: toPath(path),
      externalPath: null,
      uiRouterKey: id,
      menuAttached: true,
      order,
      collapsed: false,
      additionalFields: {},
      audience: [],
      autoSync: false,
      parent,
      items: null,
    })

    return [
      item("all-products", "All products", "/store", 0),
      ...categories.flatMap((category, index) => {
        const parent = item(
          category.id,
          category.name,
          `/categories/${category.handle}`,
          index + 1
        )
        const children = [...(category.category_children ?? [])]
          .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
          .map((child, childIndex) =>
            item(
              child.id,
              child.name,
              `/categories/${child.handle}`,
              childIndex,
              parent
            )
          )
        return [parent, ...children]
      }),
    ]
  }, [categories, toPath])

  // `contents` keeps the header sticky to the page rather than to this wrapper.
  return (
    <div className="contents" onClickCapture={handleClick}>
      <Header14
        navigation={navigation}
        global={{
          siteName: "Jersey Pasal Nepal",
          header: {
            title: "Jersey Pasal Nepal",
            subtitle: phone ? noWrap("Call the shop") : undefined,
            lightLogo: toMedia(
              `${getBaseURL()}/logo.png`,
              "Jersey Pasal Nepal"
            ),
            buttons: phone
              ? [
                  {
                    label: noWrap(phone),
                    path: `tel:${phone.replace(/\s/g, "")}`,
                    variant: "outline",
                  },
                ]
              : null,
          },
        }}
        extra={{
          searchPlaceholder: "Search kits, boots, clubs…",
          searchHref: toPath("/store"),
          userHref: toPath("/account"),
        }}
        cartAction={cartAction}
        // The header links to /wishlist by default. There is no wishlist yet.
        wishlistAction={<></>}
      />
    </div>
  )
}
