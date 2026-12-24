import { listProducts } from "@lib/data/products"
import { getDisplayPrice, isSoldOut } from "@lib/util/xsite"
import HeroView from "./hero-view"

const SIDEBAR_LIMIT = 4

/** Home hero. Shows sale products when there are any, else the newest ones. */
export default async function Hero({ countryCode }: { countryCode: string }) {
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: { limit: 50, order: "-created_at" },
  })

  const available = products.filter((p) => getDisplayPrice(p) && !isSoldOut(p))
  const onSale = available.filter((p) => getDisplayPrice(p)?.compareAt)
  const hasSale = onSale.length > 0
  const [featured, ...rest] = hasSale ? onSale : available

  return (
    <HeroView
      featured={featured}
      sidebar={rest.slice(0, SIDEBAR_LIMIT)}
      sidebarTitle={hasSale ? "On sale now" : "Just in"}
    />
  )
}
