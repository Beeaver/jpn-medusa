"use client"

import { addToCart } from "@lib/data/cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getDisplayPrice, isVariantInStock, toMedia } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Pdp1Client } from "@xsite/ui-pdp1"
import type { Pdp1Extra } from "@xsite/ui-pdp1"
import { X } from "lucide-react"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"

type ProductDetailProps = {
  product: HttpTypes.StoreProduct
  images: HttpTypes.StoreProductImage[]
  initialVariantId?: string
}

type Notice = { tone: "success" | "error"; text: string }

/**
 * Product page, from the xsite Sports PDP.
 *
 * The package has a single size picker and one price, and does not report size
 * changes. So each Medusa variant becomes one entry in the picker, and when
 * variants differ in price the entry carries its own price.
 */
export default function ProductDetail({
  product,
  images,
  initialVariantId,
}: ProductDetailProps) {
  const router = useRouter()
  const countryCode = useParams().countryCode as string
  const toPath = useLocalizedPath()
  const [isAdding, setIsAdding] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const { choices, samePrice } = useMemo(() => {
    const variants = (product.variants ?? []).filter((v) =>
      getDisplayPrice(product, v.id)
    )
    const amounts = new Set(
      variants.map((v) => getDisplayPrice(product, v.id)!.price)
    )
    const samePrice = amounts.size <= 1
    const seen = new Set<string>()

    const choices = variants.map((variant) => {
      const { currency, price } = getDisplayPrice(product, variant.id)!
      let label = variant.title || variant.sku || "Standard"
      if (!samePrice) {
        label = `${label} · ${currency} ${price.toLocaleString("en-US")}`
      }
      if (seen.has(label)) {
        label = `${label} (${variant.sku || variant.id.slice(-4)})`
      }
      seen.add(label)
      return { label, variant, inStock: isVariantInStock(variant) }
    })

    return { choices, samePrice }
  }, [product])

  const single = choices.length === 1 ? choices[0] : undefined
  const initial = choices.find((c) => c.variant.id === initialVariantId)
  const price = getDisplayPrice(product, samePrice ? initial?.variant.id : undefined)
  const inStock = choices.some((c) => c.inStock)
  const category = product.categories?.[0]

  // Only a tracked, single-variant product has one stock figure to show.
  const stockLeft =
    single?.variant.manage_inventory && !single.variant.allow_backorder
      ? single.variant.inventory_quantity ?? undefined
      : undefined

  const handleAddToBag = async ({
    size,
    quantity,
  }: {
    size: string
    quantity: number
  }) => {
    const choice = single ?? choices.find((c) => c.label === size)
    if (!choice) return

    setIsAdding(true)
    setNotice(null)

    try {
      await addToCart({ variantId: choice.variant.id, quantity, countryCode })
      setNotice({ tone: "success", text: "Added to your bag." })
      router.refresh()
    } catch {
      setNotice({
        tone: "error",
        text: "We couldn't add that. There may not be enough in stock, so try a smaller quantity.",
      })
    } finally {
      setIsAdding(false)
    }
  }

  const breadcrumbs = [
    { label: "Home", href: toPath("/") },
    { label: "All products", href: toPath("/store") },
    ...(category
      ? [
          {
            label: category.name,
            href: toPath(`/categories/${category.handle}`),
          },
        ]
      : []),
    { label: product.title },
  ]

  const specs = [
    { label: "Material", value: product.material },
    { label: "Type", value: product.type?.value },
    { label: "Country of origin", value: product.origin_country },
    { label: "Weight", value: product.weight ? `${product.weight} g` : null },
  ].filter((row): row is { label: string; value: string } => !!row.value)

  const extra: Pdp1Extra = {
    breadcrumbs,
    eyebrow: product.collection?.title || category?.name,
    badges: price?.discount
      ? [{ label: price.discount, tone: "accent" }]
      : undefined,
    printOptions: [],
    trustItems: [],
    currency: price?.currency,
    addToBagLabel: isAdding
      ? "Adding…"
      : !inStock
      ? "Sold out"
      : samePrice
      ? undefined
      : "Add to bag",
    tabs:
      product.description || specs.length
        ? [
            {
              id: "details",
              label: "Details",
              copy: product.description ?? undefined,
              rows: specs.length ? specs : undefined,
            },
          ]
        : undefined,
  }

  return (
    <div data-testid="product-container">
      <Pdp1Client
        slug={product.handle ?? ""}
        name={product.title}
        price={price?.price ?? 0}
        compareAtPrice={price?.compareAt}
        media={images.map((image) => toMedia(image.url, product.title))}
        sizes={
          single ? [] : choices.map(({ label }) => ({ label, value: label }))
        }
        unavailableSizes={choices
          .filter((c) => !c.inStock)
          .map(({ label }) => ({ label, value: label }))}
        defaultSize={initial?.inStock ? initial.label : undefined}
        inventoryQuantity={stockLeft}
        stockStatus={inStock ? "in_stock" : "out_of_stock"}
        extra={extra}
        // No wishlist or zoom yet, so drop the package's inert buttons.
        galleryActions={<></>}
        wishlistAction={<></>}
        onAddToBag={isAdding ? undefined : handleAddToBag}
        // The package always prints a "Printing (optional)" block. Hide it
        // while there are no printing options to choose from.
        className="[&_div:has(>.grid:empty)]:hidden"
      />

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center gap-4 border border-border bg-foreground px-4 py-3 text-sm text-background shadow-lg"
        >
          <span className="flex-1">{notice.text}</span>
          {notice.tone === "success" && (
            <LocalizedClientLink
              href="/cart"
              className="font-semibold underline underline-offset-4"
            >
              View bag
            </LocalizedClientLink>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
          >
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  )
}
