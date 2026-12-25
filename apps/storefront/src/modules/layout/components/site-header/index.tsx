"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { getBaseURL } from "@lib/util/env"
import { toMedia } from "@lib/util/xsite"
import { Header14, type NavigationItem } from "@xsite/ui-header14"
import { useParams } from "next/navigation"
import { ReactNode, useMemo } from "react"

type NavParent = NavigationItem["parent"]

export type MenuLink = { title: string; path: string; children?: MenuLink[] }

/** Site header, from the xsite Sports package. */
export default function SiteHeader({
  menu,
  cartAction,
}: {
  menu: MenuLink[]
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

    return menu.flatMap(({ title, path, children = [] }, index) => {
      const parent = item(path, title, path, index)
      return [
        parent,
        ...children.map((child, childIndex) =>
          item(
            `${path} ${child.path}`,
            child.title,
            child.path,
            childIndex,
            parent
          )
        ),
      ]
    })
  }, [menu, toPath])

  return (
    <Header14
      logoHref={toPath("/")}
      navigation={navigation}
      global={{
        siteName: "Jersey Pasal Nepal",
        header: {
          title: "Jersey Pasal Nepal",
          subtitle: phone ? "Call the shop" : undefined,
          lightLogo: toMedia(`${getBaseURL()}/logo.png`, "Jersey Pasal Nepal"),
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
        searchHref: toPath("/products"),
        userHref: toPath("/account"),
      }}
      cartAction={cartAction}
      // The header links to /wishlist by default. There is no wishlist yet.
      wishlistAction={<></>}
    />
  )
}
