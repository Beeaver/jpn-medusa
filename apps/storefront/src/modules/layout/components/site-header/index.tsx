"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { getBaseURL } from "@lib/util/env"
import { toMedia } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Header14, type NavigationItem } from "@xsite/ui-header14"
import { useParams } from "next/navigation"
import { ReactNode, useMemo } from "react"

type NavParent = NavigationItem["parent"]

/** Site header, from the xsite Sports package. */
export default function SiteHeader({
  categories,
  cartAction,
}: {
  categories: HttpTypes.StoreProductCategory[]
  cartAction: ReactNode
}) {
  const toPath = useLocalizedPath()
  const { phone } = getSiteContent(useParams().countryCode)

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

  return (
    <Header14
      logoHref={toPath("/")}
      navigation={navigation}
      global={{
        siteName: "Jersey Pasal Nepal",
        header: {
          title: "Jersey Pasal Nepal",
          subtitle: phone ? "Call the shop" : undefined,
          lightLogo: toMedia(
            `${getBaseURL()}/logo.png`,
            "Jersey Pasal Nepal"
          ),
          buttons: phone
            ? [
                {
                  label: phone,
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
  )
}
