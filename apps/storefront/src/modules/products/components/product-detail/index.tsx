"use client"

import { addToCart } from "@lib/data/cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import { getDisplayPrice, isVariantInStock, sortVariants, toMedia } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Breadcrumbs } from "@xsite/atom-breadcrumbs"
import { CarouselGallery } from "@xsite/atom-catalog-gallery"
import { QuantityStepper } from "@xsite/atom-quantity-stepper"
import { StockBadge } from "@xsite/atom-stock-badge"
import { VariantChips } from "@xsite/atom-variant-chips"
import { Button } from "@xsite/common/client"
import { MessageCircle, ShoppingBag, X } from "lucide-react"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useMemo, useState } from "react"

const MAX_QUANTITY = 99
const LOW_STOCK = 6

type ProductDetailProps = {
  product: HttpTypes.StoreProduct
  images: HttpTypes.StoreProductImage[]
  initialVariantId?: string
}

type Notice = { tone: "success" | "error"; text: string }

const formatMoney = (currency: string, amount: number) =>
  `${currency} ${amount.toLocaleString("en-US")}`

/**
 * Product page, composed from the production @xsite atoms. The Sports product
 * page package (pdp1) has no production release yet.
 */
export default function ProductDetail({
  product,
  images,
  initialVariantId,
}: ProductDetailProps) {
  const router = useRouter()
  const pathname = usePathname()
  const channel = useParams().countryCode as string
  const toPath = useLocalizedPath()

  // Only variants with a price in this channel can be bought here.
  const variants = useMemo(
    () =>
      sortVariants(product.variants ?? []).filter((v) =>
        getDisplayPrice(product, v.id)
      ),
    [product]
  )

  const [variantId, setVariantId] = useState(
    () =>
      (
        variants.find((v) => v.id === initialVariantId) ??
        variants.find(isVariantInStock) ??
        variants[0]
      )?.id
  )
  const [quantity, setQuantity] = useState(1)
  const [isAdding, setIsAdding] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const selected = variants.find((v) => v.id === variantId) ?? variants[0]
  const price = getDisplayPrice(product, selected?.id)

  if (!selected || !price) {
    return null
  }

  const inStock = isVariantInStock(selected)
  const tracksStock = selected.manage_inventory && !selected.allow_backorder
  const stock = selected.inventory_quantity ?? 0
  const maxQuantity = tracksStock
    ? Math.max(1, Math.min(stock, MAX_QUANTITY))
    : MAX_QUANTITY
  const category = product.categories?.[0]
  const { whatsapp } = getSiteContent(channel)

  const selectVariant = (index: number) => {
    const variant = variants[index]
    setVariantId(variant.id)
    setQuantity(1)
    // Keeps the choice shareable, and loads that variant's own images.
    router.replace(`${pathname}?v_id=${variant.id}`, { scroll: false })
  }

  const handleAddToBag = async () => {
    setIsAdding(true)
    setNotice(null)

    try {
      await addToCart({
        variantId: selected.id,
        quantity,
        countryCode: channel,
      })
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

  const specs = [
    { label: "Material", value: product.material },
    { label: "Type", value: product.type?.value },
    { label: "Country of origin", value: product.origin_country },
    { label: "Weight", value: product.weight ? `${product.weight} g` : null },
  ].filter((row) => !!row.value)

  return (
    <div
      className="mx-auto w-full max-w-screen-2xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10"
      data-testid="product-container"
    >
      <Breadcrumbs
        className="mb-5"
        items={[
          { label: "Home", href: toPath("/") },
          category
            ? {
                label: category.name,
                href: toPath(`/categories/${category.handle}`),
              }
            : { label: "All products", href: toPath("/store") },
          { label: product.title },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="min-w-0 [&_.rounded-xl]:rounded-none [&_.rounded-md]:rounded-none">
          <CarouselGallery
            key={images.map((image) => image.id).join()}
            name={product.title}
            gallery={images.map((image) => toMedia(image.url, product.title))}
            discountLabel={price.discount}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-2">
            {product.collection && (
              <LocalizedClientLink
                href={`/collections/${product.collection.handle}`}
                className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
              >
                {product.collection.title}
              </LocalizedClientLink>
            )}
            <h1
              className="text-3xl font-semibold tracking-tight"
              data-testid="product-title"
            >
              {product.title}
            </h1>
          </div>

          <p
            className="flex flex-wrap items-baseline gap-3 border-b border-border pb-5 tabular-nums"
            data-testid="product-price"
          >
            <span className="text-2xl font-semibold text-primary">
              {formatMoney(price.currency, price.price)}
            </span>
            {price.compareAt && (
              <span className="text-sm text-muted-foreground line-through">
                <span className="sr-only">Original price: </span>
                {formatMoney(price.currency, price.compareAt)}
              </span>
            )}
          </p>

          {variants.length > 1 && (
            <VariantChips
              axis={
                product.options?.length === 1
                  ? product.options[0].title
                  : "Options"
              }
              variants={variants.map((variant) => ({
                sku: variant.id,
                short: variant.title || variant.sku || "",
                inStock: isVariantInStock(variant),
              }))}
              selected={variants.indexOf(selected)}
              onSelect={selectVariant}
              className="[&>div]:flex-wrap [&_button]:min-h-10 [&_button]:min-w-11 [&_button]:rounded-none"
            />
          )}

          {(tracksStock || !inStock) && (
            <StockBadge stock={inStock ? stock : 0} lowThreshold={LOW_STOCK} />
          )}

          <div className="flex gap-2.5">
            <QuantityStepper
              value={quantity}
              onChange={setQuantity}
              max={maxQuantity}
              className="h-11 shrink-0 rounded-none [&>button]:h-11 [&>button]:w-10"
            />
            <Button
              type="button"
              size="lg"
              className="h-11 min-w-0 flex-1 rounded-none"
              disabled={!inStock || isAdding}
              onClick={handleAddToBag}
              data-testid="add-product-button"
            >
              <ShoppingBag className="size-4" />
              {!inStock ? "Sold out" : isAdding ? "Adding…" : "Add to bag"}
            </Button>
          </div>

          {whatsapp && (
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-11 rounded-none"
            >
              <a
                href={`${whatsapp}?text=${encodeURIComponent(
                  `Hi! I'm interested in ${product.title}.`
                )}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-4" />
                Ask on WhatsApp
              </a>
            </Button>
          )}

          {product.description && (
            <p
              className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground"
              data-testid="product-description"
            >
              {product.description}
            </p>
          )}

          {specs.length > 0 && (
            <dl className="divide-y divide-border border border-border text-sm">
              {specs.map(({ label, value }) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 px-4 py-3"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center gap-4 bg-foreground px-4 py-3 text-sm text-background shadow-lg"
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
