"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { getBaseURL } from "@lib/util/env"
import { toMedia } from "@lib/util/xsite"
import { Header14, type NavigationItem } from "@xsite/ui-header14"
import { useParams } from "next/navigation"
import { ReactNode, useMemo } from "react"

type NavParent = NavigationItem["parent"]

export type MenuLink = {
  title: string
  path: string
  children?: MenuLink[]
  /** Opens over the full width, in columns. */
  isWide?: boolean
}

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
    // The header takes a flat list, in which children name their parent.
    const toItems = (
      links: MenuLink[],
      parent: NavParent = null
    ): NavigationItem[] =>
      links.flatMap(({ title, path, children = [], isWide }, order) => {
        // A category can be in the menu more than once.
        const id = `${parent?.documentId ?? ""} ${path}`
        const item: NavigationItem = {
          documentId: id,
          title,
          type: "WRAPPER",
          path: toPath(path),
          externalPath: null,
          uiRouterKey: id,
          menuAttached: true,
          order,
          collapsed: false,
          additionalFields: isWide ? { dropdown: "mega" } : {},
          audience: [],
          autoSync: false,
          parent,
          items: null,
        }
        return [item, ...toItems(children, item)]
      })

    return toItems(menu)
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
        navTone: "primary",
        scrollBehavior: "hide-on-scroll",
        viewAllLabel: "See all categories",
      }}
      cartAction={cartAction}
      // The header links to /wishlist by default. There is no wishlist yet.
      wishlistAction={<></>}
    />
  )
}
