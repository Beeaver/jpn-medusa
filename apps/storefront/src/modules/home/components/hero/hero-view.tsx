"use client"

import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { getChannelLocale, getDisplayPrice, toMedia } from "@lib/util/xsite"
import { HttpTypes } from "@medusajs/types"
import { Hero24 } from "@xsite/ui-hero24"
import { useParams } from "next/navigation"

export default function HeroView({
  featured,
  sidebar,
  sidebarTitle,
}: {
  featured?: HttpTypes.StoreProduct
  sidebar: HttpTypes.StoreProduct[]
  sidebarTitle: string
}) {
  const { countryCode } = useParams()
  const toPath = useLocalizedPath()
  const featuredPrice = featured && getDisplayPrice(featured)
  const featuredImage = featured?.thumbnail || featured?.images?.[0]?.url

  return (
    <div className="[&_h1]:font-display [&_h1]:font-extrabold [&_h1]:uppercase [&_h1]:italic">
      <Hero24
        locale={getChannelLocale(countryCode)}
        title="Premium sports jerseys and apparel"
        description="Club and country kits, boots and accessories for players and fans."
        primary_buttons={[
          { label: "Shop all products", path: toPath("/products") },
          ...(featured
            ? [
                {
                  label: "See featured",
                  path: toPath(`/products/${featured.handle}`),
                },
              ]
            : []),
        ]}
        hero_image={
          featuredImage ? toMedia(featuredImage, featured?.title) : null
        }
        extra={{
          currency: featuredPrice?.currency,
          featured: featured && {
            name: featured.title,
            price: featuredPrice?.price,
            compareAt: featuredPrice?.compareAt,
            discount: featuredPrice?.discount,
          },
          dealsTitle: sidebarTitle,
          deals: sidebar.map((product) => {
            const price = getDisplayPrice(product)
            const image = product.thumbnail || product.images?.[0]?.url
            return {
              name: product.title,
              href: toPath(`/products/${product.handle}`),
              image: image
                ? { url: image, alternativeText: product.title }
                : null,
              price: price?.price,
              compareAt: price?.compareAt,
            }
          }),
          allDeals: { label: "View all products", path: toPath("/products") },
        }}
      />
    </div>
  )
}
