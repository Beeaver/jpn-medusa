import { retrieveCart } from "@lib/data/cart"
import { listCategories } from "@lib/data/categories"
import BagButton from "@modules/cart/components/bag-button"
import BagDrawer from "@modules/cart/components/bag-drawer"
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

  const itemCount =
    cart?.items?.reduce((count, item) => count + item.quantity, 0) ?? 0

  return (
    <>
      <SiteHeader
        categories={topCategories}
        cartAction={<BagButton count={itemCount} />}
      />
      <BagDrawer cart={cart} />
    </>
  )
}
