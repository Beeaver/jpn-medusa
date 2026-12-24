import { retrieveCart } from "@lib/data/cart"
import { listCategories } from "@lib/data/categories"
import CartDropdown from "@modules/layout/components/cart-dropdown"
import SiteHeader from "@modules/layout/components/site-header"

const MAX_NAV_CATEGORIES = 7

export default async function Nav() {
  const [categories, cart] = await Promise.all([
    listCategories({
      fields: "id,name,handle,rank,*category_children",
      parent_category_id: "null",
    }).catch(() => []),
    retrieveCart().catch(() => null),
  ])

  const topCategories = [...categories]
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .slice(0, MAX_NAV_CATEGORIES)

  return (
    <SiteHeader
      categories={topCategories}
      cartAction={<CartDropdown cart={cart} />}
    />
  )
}
