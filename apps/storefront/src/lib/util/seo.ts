import { getBaseURL } from "@lib/util/env"
import { isVariantInStock } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined

/** The search title and description staff set in Saleor, or else the name. */
export function getSearchTexts(product: HttpTypes.StoreProduct) {
  const { seo_title, seo_description } = product.metadata ?? {}

  return {
    title: `${text(seo_title) ?? product.title} | Jersey Pasal Nepal`,
    description:
      text(seo_description) ??
      text(product.description)?.replace(/\s+/g, " ").slice(0, 160) ??
      product.title,
  }
}

/** Price and stock for Google, or nothing when the product has no price here. */
export function getProductSchema(
  product: HttpTypes.StoreProduct,
  countryCode: string
) {
  const variants = product.variants ?? []
  const prices = variants.flatMap(
    ({ calculated_price }) => calculated_price?.calculated_amount || []
  )

  if (!prices.length) {
    return
  }

  const currency = variants
    .find(({ calculated_price }) => calculated_price?.currency_code)
    ?.calculated_price?.currency_code?.toUpperCase()

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: getSearchTexts(product).description,
    ...(product.thumbnail ? { image: product.thumbnail } : {}),
    offers: {
      "@type": "AggregateOffer",
      url: `${getBaseURL()}/${countryCode}/products/${product.handle}`,
      priceCurrency: currency,
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
      availability: variants.some(isVariantInStock)
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  }
}
