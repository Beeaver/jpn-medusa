import { retrieveCart } from "@lib/data/cart"
import { getMainMenu } from "@lib/data/menu"
import BagButton from "@modules/cart/components/bag-button"
import BagDrawer from "@modules/cart/components/bag-drawer"
import SiteHeader from "@modules/layout/components/site-header"

export default async function Nav({ countryCode }: { countryCode: string }) {
  const [menu, cart] = await Promise.all([
    getMainMenu(countryCode).catch(() => []),
    retrieveCart().catch(() => null),
  ])

  const itemCount =
    cart?.items?.reduce((count, item) => count + item.quantity, 0) ?? 0

  return (
    <>
      <SiteHeader menu={menu} cartAction={<BagButton count={itemCount} />} />
      <BagDrawer cart={cart} />
    </>
  )
}
