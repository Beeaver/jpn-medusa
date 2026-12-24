/**
 * Storefront channels, mirroring the backend's src/lib/channels/config.ts and
 * Saleor's channels. The first URL segment is the channel slug
 * (/main/products/<handle>), as on the Saleor storefront, so existing URLs keep
 * working unchanged.
 *
 * Configure with NEXT_PUBLIC_CHANNELS (JSON), for example:
 *   [{"slug":"main","country":"np","publishableKey":"pk_...","default":true}]
 * Without it, one channel "main" (Nepal) uses NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY.
 * Publishable keys are public by design, so they can live in the bundle.
 */

export type StorefrontChannel = {
  slug: string
  /** ISO-2 country used to pick the channel's region. */
  country: string
  publishableKey: string
  default?: boolean
}

function parseChannels(): StorefrontChannel[] {
  const raw = process.env.NEXT_PUBLIC_CHANNELS

  if (raw) {
    const parsed = JSON.parse(raw) as StorefrontChannel[]
    if (!Array.isArray(parsed) || !parsed.length) {
      throw new Error("NEXT_PUBLIC_CHANNELS must be a non-empty JSON array")
    }
    const channels = parsed.map((c) => ({
      ...c,
      slug: c.slug.toLowerCase(),
      country: c.country.toLowerCase(),
    }))
    if (!channels.some((c) => c.default)) {
      channels[0].default = true
    }
    return channels
  }

  return [
    {
      slug: "main",
      country: (process.env.NEXT_PUBLIC_DEFAULT_REGION || "np").toLowerCase(),
      publishableKey: process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
      default: true,
    },
  ]
}

export const CHANNELS: StorefrontChannel[] = parseChannels()

export const DEFAULT_CHANNEL: StorefrontChannel =
  CHANNELS.find((c) => c.default) ?? CHANNELS[0]

export function getChannel(
  slug: string | string[] | undefined | null
): StorefrontChannel | undefined {
  const value = (Array.isArray(slug) ? slug[0] : slug)?.toLowerCase()
  return CHANNELS.find((c) => c.slug === value)
}

/** The channel for a URL segment, falling back to the default channel. */
export function resolveChannel(
  slug: string | string[] | undefined | null
): StorefrontChannel {
  return getChannel(slug) ?? DEFAULT_CHANNEL
}

/** Header that scopes a Store API call to the channel's sales channel. */
export function channelHeaders(
  slug: string | string[] | undefined | null
): Record<string, string> {
  const { publishableKey } = resolveChannel(slug)
  return publishableKey ? { "x-publishable-api-key": publishableKey } : {}
}
