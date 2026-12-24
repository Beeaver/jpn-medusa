import { getChannel } from "@lib/channels"
import { HttpTypes } from "@medusajs/types"
import type { Pdp1Variant } from "@xsite/ui-pdp1"
import { getProductPrice } from "./get-product-price"

/**
 * Adapters from Medusa data to the props of the @xsite packages, which are
 * shaped after a CMS media record.
 */
export function toMedia(url: string, alt = "") {
  const format = {
    name: alt,
    hash: "",
    ext: "",
    mime: "",
    width: 0,
    height: 0,
    size: 0,
    path: "",
    url,
  }

  return {
    id: 0,
    name: alt,
    alternativeText: alt,
    caption: "",
    width: 0,
    height: 0,
    formats: {
      thumbnail: format,
      small: format,
      medium: format,
      large: format,
    },
    hash: "",
    ext: "",
    mime: "",
    size: 0,
    url,
    previewUrl: "",
    provider: "medusa",
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }
}

export function isVariantInStock(variant: HttpTypes.StoreProductVariant) {
  return (
    !variant.manage_inventory ||
    !!variant.allow_backorder ||
    (variant.inventory_quantity ?? 0) > 0
  )
}

export function isSoldOut(product: HttpTypes.StoreProduct) {
  return !!product.variants?.length && !product.variants.some(isVariantInStock)
}

/** Price fields for a product, in the currency Medusa priced it in. */
export function getDisplayPrice(
  product: HttpTypes.StoreProduct,
  variantId?: string
) {
  const { cheapestPrice, variantPrice } = getProductPrice({
    product,
    variantId,
  })
  const price = variantId ? variantPrice : cheapestPrice

  if (!price) {
    return null
  }

  const onSale = price.original_price_number > price.calculated_price_number

  return {
    currency: (price.currency_code ?? "").toUpperCase(),
    price: price.calculated_price_number,
    compareAt: onSale ? price.original_price_number : undefined,
    discount: onSale ? `-${price.percentage_diff}%` : undefined,
  }
}

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "4XL",
]

/** Orders variants by their Medusa rank, then as sizes (S, M, L or 40, 41, 42). */
export function sortVariants(variants: HttpTypes.StoreProductVariant[]) {
  const sizeIndex = (title?: string | null) => {
    const index = SIZE_ORDER.indexOf((title ?? "").trim().toUpperCase())
    return index === -1 ? SIZE_ORDER.length : index
  }

  return [...variants].sort(
    (a, b) =>
      (a.variant_rank ?? 0) - (b.variant_rank ?? 0) ||
      sizeIndex(a.title) - sizeIndex(b.title) ||
      (a.title ?? "").localeCompare(b.title ?? "", "en", { numeric: true })
  )
}

/** Most of one item a customer can order online. */
export const MAX_QUANTITY = 99

/** Units left to sell, or undefined when Medusa does not limit the variant. */
export function getTrackedStock(variant: HttpTypes.StoreProductVariant) {
  return variant.manage_inventory && !variant.allow_backorder
    ? Math.max(0, variant.inventory_quantity ?? 0)
    : undefined
}

/** The variants on sale in this channel, in the shape of the xsite product page. */
export function toPdpVariants(product: HttpTypes.StoreProduct): Pdp1Variant[] {
  return sortVariants(product.variants ?? []).flatMap((variant) => {
    const price = getDisplayPrice(product, variant.id)

    return price
      ? {
          id: variant.id,
          size: variant.title || variant.sku || "",
          price: price.price,
          compareAtPrice: price.compareAt,
          sku: variant.sku ?? undefined,
          inventoryQuantity: getTrackedStock(variant),
          maxQuantity: MAX_QUANTITY,
        }
      : []
  })
}

/** Number format for a channel, such as en-NP. */
export function getChannelLocale(channel: string | string[] | undefined) {
  const country = getChannel(channel)?.country
  return country ? `en-${country.toUpperCase()}` : undefined
}
