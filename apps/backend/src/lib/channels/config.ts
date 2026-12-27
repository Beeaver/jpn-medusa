/**
 * Store topology for Jersey Pasal Nepal, mirroring Saleor channels.
 *
 * A Saleor channel bundles currency, countries, product availability, prices
 * and warehouses. In Medusa that is spread over several records:
 *
 *   Saleor channel            -> Medusa sales channel (+ its publishable key)
 *   channel currency/country  -> region (one per currency/country set)
 *   channel warehouses        -> stock locations linked to the sales channel
 *   product channel listing   -> product <-> sales channel link (import)
 *   variant channel price     -> variant price in the region's currency (import)
 *
 * Each channel's `handle` is its Saleor slug, so storefront URLs such as
 * /main/products/<slug> stay the same as today.
 *
 * Add a channel here, deploy, then run:
 *   npx medusa exec ./src/scripts/sync-channels.js   (inside the backend container)
 */

export type ShippingOptionConfig = {
  name: string
  code: string
  description: string
  /** Prices by currency code, in major units (NPR 150 = 150). */
  prices: Record<string, number>
}

export type StockLocationConfig = {
  key: string
  name: string
  address: { address_1: string; city: string; country_code: string }
  /** Home delivery shipped from this location. */
  delivery?: { countries: string[]; options: ShippingOptionConfig[] }
  /** Customers collect from this location. */
  pickup?: { countries: string[]; option: ShippingOptionConfig }
}

export type RegionConfig = {
  key: string
  name: string
  currency: string
  countries: string[]
  /** Prices in this region already include tax (true for Nepal today). */
  taxInclusive: boolean
  paymentProviders: string[]
}

export type ChannelConfig = {
  /** Saleor channel slug; also the first URL segment on the storefront. */
  handle: string
  name: string
  description?: string
  region: string
  stockLocations: string[]
  /** The channel used when a URL has no channel. */
  isDefault?: boolean
}

/**
 * The same from every location. A bag that several locations can send shows each
 * option once at checkout, because the storefront matches them by `code`.
 */
const HOME_DELIVERY: ShippingOptionConfig[] = [
  {
    name: "Inside Valley",
    code: "inside-valley",
    description: "Kathmandu, Lalitpur and Bhaktapur",
    prices: { npr: 150 },
  },
  {
    name: "Outside Valley",
    code: "outside-valley",
    description: "Delivery anywhere else in Nepal",
    prices: { npr: 250 },
  },
]

export const STOCK_LOCATIONS: StockLocationConfig[] = [
  {
    key: "kathmandu",
    name: "Newroad, Kathmandu",
    address: {
      address_1: "Newroad Complex, Newroad",
      city: "Kathmandu",
      country_code: "NP",
    },
    delivery: {
      countries: ["np"],
      options: HOME_DELIVERY,
    },
    pickup: {
      countries: ["np"],
      option: {
        name: "Pickup at Newroad, Kathmandu",
        code: "pickup-kathmandu",
        description: "Collect from Newroad Complex, Kathmandu",
        prices: { npr: 0 },
      },
    },
  },
  {
    key: "pokhara",
    name: "Pokhara",
    address: {
      address_1: "Pokhara 4, Gairapatan",
      city: "Pokhara",
      country_code: "NP",
    },
    delivery: { countries: ["np"], options: HOME_DELIVERY },
    pickup: {
      countries: ["np"],
      option: {
        name: "Pickup at Pokhara",
        code: "pickup-pokhara",
        description: "Collect from Pokhara 4, Gairapatan",
        prices: { npr: 0 },
      },
    },
  },
]

export const REGIONS: RegionConfig[] = [
  {
    key: "nepal",
    name: "Nepal",
    currency: "npr",
    countries: ["np"],
    taxInclusive: true,
    paymentProviders: ["pp_system_default", "pp_esewa_esewa"],
  },
]

/**
 * Only "main" is confirmed from the live site so far. Add the other Saleor
 * channels once their slugs, currencies and warehouses are known.
 */
export const CHANNELS: ChannelConfig[] = [
  {
    handle: "main",
    name: "Jersey Pasal Nepal Web",
    description: "Website (Saleor channel main)",
    region: "nepal",
    stockLocations: ["kathmandu", "pokhara"],
    isDefault: true,
  },
]

/**
 * Publishable key token for a channel, if one is fixed through the
 * environment: MEDUSA_PUBLISHABLE_KEY_<HANDLE> (e.g. ..._MAIN), or
 * MEDUSA_PUBLISHABLE_KEY for the default channel.
 */
export function publishableKeyFromEnv(
  channel: ChannelConfig,
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const specific =
    env[`MEDUSA_PUBLISHABLE_KEY_${channel.handle.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`]
  if (specific) {
    return specific
  }
  return channel.isDefault ? env.MEDUSA_PUBLISHABLE_KEY : undefined
}

export function validateTopology(
  channels: ChannelConfig[] = CHANNELS,
  regions: RegionConfig[] = REGIONS,
  locations: StockLocationConfig[] = STOCK_LOCATIONS
): void {
  const regionKeys = new Set(regions.map((r) => r.key))
  const locationKeys = new Set(locations.map((l) => l.key))
  const handles = new Set<string>()
  const countries = new Set<string>()

  for (const region of regions) {
    for (const country of region.countries) {
      if (countries.has(country)) {
        throw new Error(
          `Country ${country} is in more than one region; Medusa allows a country in one region only`
        )
      }
      countries.add(country)
    }
  }

  if (channels.filter((c) => c.isDefault).length !== 1) {
    throw new Error("Exactly one channel must be the default")
  }

  for (const channel of channels) {
    if (!/^[a-z0-9-]+$/.test(channel.handle)) {
      throw new Error(`Channel handle "${channel.handle}" must be a lowercase slug`)
    }
    if (handles.has(channel.handle)) {
      throw new Error(`Duplicate channel handle "${channel.handle}"`)
    }
    handles.add(channel.handle)
    if (!regionKeys.has(channel.region)) {
      throw new Error(`Channel ${channel.handle} uses unknown region ${channel.region}`)
    }
    for (const key of channel.stockLocations) {
      if (!locationKeys.has(key)) {
        throw new Error(`Channel ${channel.handle} uses unknown stock location ${key}`)
      }
    }
  }
}
