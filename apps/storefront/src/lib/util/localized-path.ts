import { resolveChannel } from "@lib/channels"

/**
 * Builds a storefront path inside a channel: localizedPath("main", "/cart")
 * gives "/main/cart". The route segment named [countryCode] holds the channel
 * slug (kept under that name to stay close to the Medusa starter).
 */
export function localizedPath(
  channel: string | string[] | undefined | null,
  path: string
): string {
  const { slug } = resolveChannel(channel)
  const normalized = path.startsWith("/") ? path : `/${path}`

  return normalized === "/" ? `/${slug}` : `/${slug}${normalized}`
}
