import { Metadata } from "next"
import { notFound } from "next/navigation"
import { listProducts } from "@lib/data/products"
import { getJerseyOptions } from "@lib/data/jersey-options"
import { getTeamSetup } from "@lib/data/team"
import { getRegion } from "@lib/data/regions"
import { getProductSchema, getSearchTexts } from "@lib/util/seo"
import ProductTemplate from "@modules/products/templates"
import { HttpTypes } from "@medusajs/types"

type Props = {
  params: Promise<{ countryCode: string; handle: string }>
  searchParams: Promise<{ v_id?: string }>
}

function getImagesForVariant(
  product: HttpTypes.StoreProduct,
  selectedVariantId?: string
) {
  if (!selectedVariantId || !product.variants) {
    return product.images
  }

  const variant = product.variants!.find((v) => v.id === selectedVariantId)
  if (!variant || !variant.images?.length) {
    return product.images
  }

  const imageIdsMap = new Map(variant.images!.map((i) => [i.id, true]))
  return product.images?.filter((i) => imageIdsMap.has(i.id)) ?? null
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const { handle } = params
  const region = await getRegion(params.countryCode)

  if (!region) {
    notFound()
  }

  const product = await listProducts({
    countryCode: params.countryCode,
    queryParams: { handle },
  }).then(({ response }) => response.products[0])

  if (!product) {
    notFound()
  }

  const { title, description } = getSearchTexts(product)

  return {
    title,
    description,
    alternates: {
      canonical: `/${params.countryCode}/products/${product.handle}`,
    },
    openGraph: {
      title,
      description,
      images: product.thumbnail ? [product.thumbnail] : [],
    },
  }
}

export default async function ProductPage(props: Props) {
  const params = await props.params
  const region = await getRegion(params.countryCode)
  const searchParams = await props.searchParams

  const selectedVariantId = searchParams.v_id

  if (!region) {
    notFound()
  }

  const pricedProduct = await listProducts({
    countryCode: params.countryCode,
    queryParams: { handle: params.handle },
  }).then(({ response }) => response.products[0])

  if (!pricedProduct) {
    notFound()
  }

  const images = getImagesForVariant(pricedProduct, selectedVariantId)
  const [{ products: teamProducts }, jerseyOptions] = await Promise.all([
    getTeamSetup(params.countryCode),
    getJerseyOptions(params.countryCode, pricedProduct.id),
  ])

  const schema = getProductSchema(pricedProduct, params.countryCode)

  return (
    <>
      {schema && (
        <script
          type="application/ld+json"
          // Escaped, so that no product text can end the script.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
          }}
        />
      )}
      <ProductTemplate
        product={pricedProduct}
        countryCode={params.countryCode}
        images={images ?? []}
        selectedVariantId={selectedVariantId}
        isTeamJersey={!!teamProducts[pricedProduct.id]}
        jerseyOptions={jerseyOptions}
      />
    </>
  )
}
