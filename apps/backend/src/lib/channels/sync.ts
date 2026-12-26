import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  CHANNELS,
  ChannelConfig,
  publishableKeyFromEnv,
  REGIONS,
  RegionConfig,
  STOCK_LOCATIONS,
  StockLocationConfig,
  ShippingOptionConfig,
  validateTopology,
} from "./config"

export const channelMarker = (handle: string) => `[channel:${handle}]`

type Topology = {
  channels: ChannelConfig[]
  regions: RegionConfig[]
  locations: StockLocationConfig[]
}

/** Lets customers have orders sent home from a stock location. */
export async function addDelivery(
  container: MedusaContainer,
  { name, delivery }: StockLocationConfig,
  locationId: string
): Promise<void> {
  if (delivery) {
    await addFulfillmentSet(container, locationId, {
      name: `Delivery from ${name}`,
      type: "shipping",
      zone: `${name} delivery`,
      ...delivery,
    })
  }
}

/** Lets customers collect orders from a stock location. */
async function addPickup(
  container: MedusaContainer,
  { name, pickup }: StockLocationConfig,
  locationId: string
): Promise<void> {
  if (pickup) {
    await addFulfillmentSet(container, locationId, {
      name: `Pickup at ${name}`,
      type: "pickup",
      zone: `${name} store`,
      countries: pickup.countries,
      options: [pickup.option],
    })
  }
}

async function addFulfillmentSet(
  container: MedusaContainer,
  locationId: string,
  input: {
    name: string
    type: "shipping" | "pickup"
    zone: string
    countries: string[]
    options: ShippingOptionConfig[]
  }
): Promise<void> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: profiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })
  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code"],
  })

  const set = await container
    .resolve(ModuleRegistrationName.FULFILLMENT)
    .createFulfillmentSets({
      name: input.name,
      type: input.type,
      service_zones: [
        {
          name: input.zone,
          geo_zones: input.countries.map((country_code) => ({
            country_code,
            type: "country" as const,
          })),
        },
      ],
    })
  await container.resolve(ContainerRegistrationKeys.LINK).create({
    [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
    [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
  })
  await createShippingOptionsWorkflow(container).run({
    input: input.options.map((option) => ({
      name: option.name,
      price_type: "flat" as const,
      provider_id: "manual_manual",
      service_zone_id: set.service_zones[0].id,
      shipping_profile_id: profiles[0].id,
      type: {
        label: option.name,
        description: option.description,
        code: option.code,
      },
      prices: Object.entries(option.prices).flatMap(([currency, amount]) => [
        { currency_code: currency, amount },
        ...regions
          .filter((r) => r.currency_code === currency)
          .map((r) => ({ region_id: r.id, amount })),
      ]),
      rules: [
        { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
        { attribute: "is_return", value: "false", operator: "eq" as const },
      ],
    })),
  })
}

/**
 * Creates whatever part of the configured store topology is missing.
 * Safe to run again: existing records (matched by name) are left alone,
 * apart from new links between channels, keys and stock locations.
 */
export async function syncStoreTopology(
  container: MedusaContainer,
  topology: Topology = {
    channels: CHANNELS,
    regions: REGIONS,
    locations: STOCK_LOCATIONS,
  }
): Promise<void> {
  const { channels, regions, locations } = topology
  validateTopology(channels, regions, locations)

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)

  // Regions -----------------------------------------------------------------
  const { data: existingRegions } = await query.graph({
    entity: "region",
    fields: ["id", "name", "currency_code"],
  })
  const regionIds = new Map<string, string>()
  for (const region of regions) {
    const found = existingRegions.find((r) => r.name === region.name)
    if (found) {
      regionIds.set(region.key, found.id)
      continue
    }
    const {
      result: [created],
    } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: region.name,
            currency_code: region.currency,
            countries: region.countries,
            is_tax_inclusive: region.taxInclusive,
            payment_providers: region.paymentProviders,
          },
        ],
      },
    })
    regionIds.set(region.key, created.id)
    logger.info(`Created region ${region.name} (${region.currency})`)
  }

  // Tax regions: prices already include VAT, so no default rate yet.
  const { data: taxRegions } = await query.graph({
    entity: "tax_region",
    fields: ["country_code"],
  })
  const taxCountries = new Set(taxRegions.map((t) => t.country_code))
  const missingTax = regions
    .flatMap((r) => r.countries)
    .filter((c) => !taxCountries.has(c))
  if (missingTax.length) {
    await createTaxRegionsWorkflow(container).run({
      input: missingTax.map((country_code) => ({
        country_code,
        provider_id: "tp_system",
      })),
    })
  }

  // Stock locations with their delivery and pickup options -------------------
  const { data: existingLocations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
  })
  const locationIds = new Map<string, string>()

  for (const location of locations) {
    const found = existingLocations.find((l) => l.name === location.name)
    if (found) {
      locationIds.set(location.key, found.id)
      continue
    }

    const {
      result: [created],
    } = await createStockLocationsWorkflow(container).run({
      input: { locations: [{ name: location.name, address: location.address }] },
    })
    locationIds.set(location.key, created.id)

    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: created.id },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
    })

    await addDelivery(container, location, created.id)
    await addPickup(container, location, created.id)
    logger.info(`Created stock location ${location.name}`)
  }

  // Sales channels, publishable keys and stock links ------------------------
  const { data: existingChannels } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "name", "description", "stock_locations.id"],
  })
  const { data: existingKeys } = await query.graph({
    entity: "api_key",
    fields: ["id", "title", "type", "sales_channels.id"],
    filters: { type: "publishable" },
  })
  const channelIds = new Map<string, string>()

  for (const channel of channels) {
    const marker = channelMarker(channel.handle)
    let salesChannel = existingChannels.find(
      (c) => c.name === channel.name || c.description?.includes(marker)
    )

    if (!salesChannel) {
      const {
        result: [created],
      } = await createSalesChannelsWorkflow(container).run({
        input: {
          salesChannelsData: [
            {
              name: channel.name,
              // The handle is kept in the description so renames in the
              // admin do not break the match.
              description: [channel.description, marker]
                .filter(Boolean)
                .join(" · "),
            },
          ],
        },
      })
      salesChannel = { ...created, stock_locations: [] } as any
      logger.info(`Created sales channel ${channel.name} (${channel.handle})`)
    }
    const salesChannelId = salesChannel!.id
    channelIds.set(channel.handle, salesChannelId)

    // Stock locations the channel sells from (Saleor channel warehouses).
    const linked = new Set(
      (salesChannel!.stock_locations ?? []).map((l) => l?.id)
    )
    for (const key of channel.stockLocations) {
      const locationId = locationIds.get(key)!
      if (!linked.has(locationId)) {
        await linkSalesChannelsToStockLocationWorkflow(container).run({
          input: { id: locationId, add: [salesChannelId] },
        })
      }
    }

    // One publishable key per channel: the storefront picks the key by URL.
    const title = `Storefront: ${channel.handle}`
    let key = existingKeys.find((k) => k.title === title)
    if (!key) {
      const {
        result: [created],
      } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title, type: "publishable", created_by: "" }],
        },
      })
      key = { ...created, sales_channels: [] } as any
    }
    if (!(key!.sales_channels ?? []).some((c) => c?.id === salesChannelId)) {
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: key!.id, add: [salesChannelId] },
      })
    }

    const token = publishableKeyFromEnv(channel)
    if (token) {
      const redacted = `${token.slice(0, 6)}***${token.slice(-3)}`
      await pg.raw(
        `UPDATE api_key SET token = ?, redacted = ? WHERE id = ? AND type = 'publishable' AND token <> ?`,
        [token, redacted, key!.id, token]
      )
    }
  }

  // Store: currencies of all regions, default channel -------------------------
  const defaultChannel = channels.find((c) => c.isDefault)!
  const defaultRegion = regions.find((r) => r.key === defaultChannel.region)!
  const currencies = [...new Set(regions.map((r) => r.currency))]
  const supported_currencies = currencies.map((currency_code) => ({
    currency_code,
    is_default: currency_code === defaultRegion.currency,
    is_tax_inclusive: regions.some(
      (r) => r.currency === currency_code && r.taxInclusive
    ),
  }))

  const { data: stores } = await query.graph({
    entity: "store",
    fields: ["id"],
  })
  if (!stores.length) {
    await createStoresWorkflow(container).run({
      input: {
        stores: [
          {
            name: "Jersey Pasal Nepal",
            supported_currencies,
            default_sales_channel_id: channelIds.get(defaultChannel.handle),
          },
        ],
      },
    })
  } else {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: stores[0].id },
        update: {
          name: "Jersey Pasal Nepal",
          supported_currencies,
          default_sales_channel_id: channelIds.get(defaultChannel.handle),
        },
      },
    })
  }

  logger.info(
    `Store topology in sync: ${channels.length} channel(s), ${regions.length} region(s), ${locations.length} stock location(s)`
  )
}
