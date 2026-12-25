import { CategoryLink, listFilledCategories } from "@lib/data/catalogue"
import { listCollections } from "@lib/data/collections"

import type { MenuLink } from "@modules/layout/components/site-header"

/** Named in the menu itself. The others are under "All categories". */
const MAIN_CATEGORIES: Record<string, string | undefined> = {
  jerseys: undefined,
  "boots-shoes": "Boots & Shoes",
  "world-cup-jersey-2026": "World Cup 2026",
}

/** The main menu, with only links that have products behind them. */
export async function getMainMenu(countryCode: string): Promise<MenuLink[]> {
  const [categories, { collections }] = await Promise.all([
    listFilledCategories(countryCode),
    listCollections({ fields: "id,handle,title" }),
  ])

  const everyCategory = categories.flatMap(function withChildren(
    category
  ): CategoryLink[] {
    return [category, ...category.children.flatMap(withChildren)]
  })
  const toLink = ({ name, handle, children }: CategoryLink): MenuLink => ({
    title: name,
    path: `/categories/${handle}`,
    children: children.map(toLink),
  })
  const collectionLink = (handle: string) =>
    collections
      .filter((collection) => collection.handle === handle)
      .map(({ title }) => ({ title, path: `/collections/${handle}` }))

  return [
    { title: "All Products", path: "/products" },
    ...collectionLink("new-arrivals"),
    ...Object.entries(MAIN_CATEGORIES).flatMap(([handle, title]) =>
      everyCategory
        .filter((category) => category.handle === handle)
        .map((category) => ({
          ...toLink(category),
          ...(title && { title }),
        }))
    ),
    ...collectionLink("featured-products"),
    {
      title: "All Categories",
      path: "/categories",
      children: categories.map(toLink),
      isWide: true,
    },
  ]
}
