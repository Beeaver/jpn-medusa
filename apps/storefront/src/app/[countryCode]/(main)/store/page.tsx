import { SearchParams } from "@lib/catalogue/filters"
import { localizedPath } from "@lib/util/localized-path"
import { permanentRedirect } from "next/navigation"

/** The list of all products is at /products, as on the Saleor storefront. */
export default async function StorePage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<SearchParams>
}) {
  const { countryCode } = await props.params
  const query = new URLSearchParams(
    Object.entries(await props.searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((v) => [key, v])
    )
  ).toString()

  permanentRedirect(
    localizedPath(countryCode, `/products${query ? `?${query}` : ""}`)
  )
}
