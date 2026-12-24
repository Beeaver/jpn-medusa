import { retrieveCart } from "@lib/data/cart"
import { listTopCategories } from "@lib/data/categories"
import BagButton from "@modules/cart/components/bag-button"
import BagDrawer from "@modules/cart/components/bag-drawer"
import SiteHeader from "@modules/layout/components/site-header"

const MAX_NAV_CATEGORIES = 7

export default async function Nav() {
  const [categories, cart] = await Promise.all([
    listTopCategories().catch(() => []),
    retrieveCart().catch(() => null),
  ])

  const itemCount =
    cart?.items?.reduce((count, item) => count + item.quantity, 0) ?? 0

  return (
    <>
      <SiteHeader
        categories={categories.slice(0, MAX_NAV_CATEGORIES)}
        cartAction={<BagButton count={itemCount} />}
      />
      <BagDrawer cart={cart} />
    </>
  )
}
