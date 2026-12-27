"use client"

import { checkBag } from "@lib/data/bag"
import { addToCart } from "@lib/data/cart"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getSiteContent } from "@lib/site-content"
import {
  JerseyOptions,
  PRINT_LIMITS,
  toPdpSizeGuide,
} from "@lib/util/jersey-options"
import {
  getChannelLocale,
  getDisplayPrice,
  toPdpVariants,
} from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { openBagDrawer } from "@modules/cart/components/bag-drawer"
import { Pdp1Client, type Pdp1Selection } from "@xsite/ui-pdp1"
import { Button } from "@xsite/common/client"
import Link from "next/link"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useMemo, useState } from "react"

const LOW_STOCK = 6

type ProductDetailProps = {
  product: HttpTypes.StoreProduct
  images: HttpTypes.StoreProductImage[]
  initialVariantId?: string
  isTeamJersey?: boolean
  jerseyOptions: JerseyOptions
}

/** Product page: maps a Medusa product onto the xsite Sports product page. */
export default function ProductDetail({
  product,
  images,
  initialVariantId,
  isTeamJersey,
  jerseyOptions: { print: printing, size_guide: sizeGuide },
}: ProductDetailProps) {
  const router = useRouter()
  const pathname = usePathname()
  const channel = useParams().countryCode as string
  const toPath = useLocalizedPath()

  // Only variants with a price in this channel can be bought here.
  const variants = useMemo(() => toPdpVariants(product), [product])
  const [variantId, setVariantId] = useState(
    () =>
      (
        variants.find((v) => v.id === initialVariantId) ??
        variants.find((v) => v.inventoryQuantity !== 0) ??
        variants[0]
      )?.id
  )

  const selected = variants.find((v) => v.id === variantId) ?? variants[0]
  const price = getDisplayPrice(product, selected?.id)

  if (!selected || !price) {
    return null
  }

  const stock = selected.inventoryQuantity
  const isSoldOut = stock === 0
  const isLowStock = stock != null && stock < LOW_STOCK
  const hasOneVariant = variants.length === 1
  const category = product.categories?.[0]
  const { whatsapp, trust } = getSiteContent(channel)

  const handleSizeChange = (_size: string, variant?: { id: string }) => {
    if (!variant) return
    setVariantId(variant.id)
    // Keeps the choice shareable, and loads that variant's own images.
    router.replace(`${pathname}?v_id=${variant.id}`, { scroll: false })
  }

  const add = ({ quantity, personalisation }: Pdp1Selection) =>
    addToCart({
      variantId: selected.id,
      quantity,
      countryCode: channel,
      print: personalisation,
    })

  // A rejection is shown by the product page, which then allows a retry.
  const handleAddToBag = async (selection: Pdp1Selection) => {
    await add(selection)
    router.refresh()
    openBagDrawer()
  }

  // Straight to checkout, together with anything already in the bag. The bag
  // page explains what is wrong when it can't be checked out.
  const handleBuyNow = async (selection: Pdp1Selection) => {
    await add(selection)
    // The item is in the bag now, so a failure must not lead to adding it again.
    const isReady = await checkBag().then(
      ({ error }) => !error,
      () => false
    )
    router.push(toPath(isReady ? "/checkout" : "/cart"))
  }

  const rows = [
    { label: "Material", value: product.material },
    { label: "Type", value: product.type?.value },
    { label: "Country of origin", value: product.origin_country },
    { label: "Weight", value: product.weight ? `${product.weight} g` : null },
  ].filter((row): row is { label: string; value: string } => !!row.value)

  return (
    <div data-testid="product-container">
      <Pdp1Client
        id={product.id}
        name={product.title}
        linkComponent={Link}
        currency={price.currency}
        locale={getChannelLocale(channel)}
        variants={variants}
        selectedVariantId={selected.id}
        hideSizePicker={hasOneVariant}
        images={images.map(({ url }) => ({ url, alt: product.title }))}
        printOptions={[]}
        personalisation={
          printing
            ? {
                label: "Add your name and number",
                description: printing.note ?? undefined,
                price: printing.charge,
                ...PRINT_LIMITS,
              }
            : undefined
        }
        trustItems={trust}
        // The package's place for an action next to "Add to bag".
        wishlistAction={
          isTeamJersey && (
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-11 shrink-0 rounded-none px-4"
            >
              <Link href={toPath(`/products/${product.handle}/team`)}>
                Order for team
              </Link>
            </Button>
          )
        }
        onSizeChange={handleSizeChange}
        onAddToBag={handleAddToBag}
        onBuyNow={handleBuyNow}
        labels={{
          size:
            product.options?.length === 1
              ? product.options[0].title
              : "Options",
          addToBag: isSoldOut ? "Sold out" : "Add to bag",
          soldOut: "Sold out",
          stock: isLowStock ? "Only {count} left in {size}" : undefined,
          pending: "Adding to your bag…",
          guide: "Size guide",
          buyNow: "Buy now",
          buyNowPending: "Opening checkout…",
          actionError:
            "We couldn't add that. There may not be enough in stock, so try a smaller quantity.",
        }}
        extra={{
          breadcrumbs: [
            { label: "Home", href: toPath("/") },
            category
              ? {
                  label: category.name,
                  href: toPath(`/categories/${category.handle}`),
                }
              : { label: "All products", href: toPath("/products") },
            { label: product.title },
          ],
          eyebrow: product.collection?.title,
          sizeGuide: sizeGuide
            ? toPdpSizeGuide(
                sizeGuide,
                variants.map(({ size }) => size)
              )
            : undefined,
          badges: [
            ...(price.discount
              ? [{ label: price.discount, tone: "accent" as const }]
              : []),
            // The stock label belongs to the size picker, so show it here
            // when there is no size to pick.
            ...(hasOneVariant && isLowStock && !isSoldOut
              ? [{ label: `Only ${stock} left`, tone: "accent" as const }]
              : []),
          ],
          whatsappLabel: "Ask on WhatsApp",
          whatsappHref: whatsapp
            ? `${whatsapp}?text=${encodeURIComponent(
                `Hi! I'm interested in ${product.title}.`
              )}`
            : undefined,
          tabs:
            product.description || rows.length
              ? [
                  {
                    id: "details",
                    label: "Details",
                    copy: product.description ?? undefined,
                    rows,
                  },
                ]
              : [],
        }}
      />
    </div>
  )
}
