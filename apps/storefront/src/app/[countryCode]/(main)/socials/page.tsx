import { localizedPath } from "@lib/util/localized-path"
import { permanentRedirect } from "next/navigation"

/** The Saleor storefront had a page of its own for these links. */
export default async function SocialsPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  permanentRedirect(localizedPath(countryCode, "/contact"))
}
