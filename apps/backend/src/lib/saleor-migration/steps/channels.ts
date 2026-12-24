import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { linkSalesChannelsToStockLocationWorkflow } from "@medusajs/medusa/core-flows"
import {
  CHANNELS,
  ChannelConfig,
  RegionConfig,
  REGIONS,
  STOCK_LOCATIONS,
  StockLocationConfig,
} from "../../channels/config"
import { syncStoreTopology } from "../../channels/sync"
import { findSalesChannels, selectedChannels, StepContext } from "../context"
import { MigrationError, SaleorWarehouse } from "../types"

const locationName = (warehouse: SaleorWarehouse) => warehouse.name.trim()

/** Medusa stock location id for each Saleor warehouse that is not skipped. */
export async function resolveLocations(ctx: StepContext): Promise<Map<string, string>> {
  const query = ctx.container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
  })
  const resolved = new Map<string, string>()
  for (const warehouse of await ctx.source.warehouses()) {
    const choice = ctx.settings.warehouses[warehouse.id] ?? "skip"
    if (choice === "skip") {
      continue
    }
    const location = locations.find((l) =>
      choice === "new" ? l.name === locationName(warehouse) : l.id === choice
    )
    if (!location) {
      throw new MigrationError(
        `Warehouse "${warehouse.name}" has no stock location in Medusa yet. Run the Channels step first.`
      )
    }
    resolved.set(warehouse.id, location.id)
  }
  return resolved
}

/** Channels, their regions, and the stock locations they sell from. */
export async function importChannels(ctx: StepContext): Promise<void> {
  const { container, report, settings, source } = ctx
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const channels = await selectedChannels(ctx)
  const warehouses = await source.warehouses()
  report.total(channels.length)

  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "name", "currency_code", "countries.iso_2"],
  })
  const before = await findSalesChannels(container)

  // Extends the configured topology with what only Saleor knows about.
  const newRegions: RegionConfig[] = []
  const newChannels: ChannelConfig[] = []
  for (const channel of channels) {
    if (before(channel.slug)) {
      report.add("unchanged")
      continue
    }
    const home = regions.find((r) =>
      r.countries?.some((c) => c?.iso_2 === channel.country)
    )
    if (home && home.currency_code !== channel.currency) {
      report.fail(
        new MigrationError(
          `It sells in ${channel.currency.toUpperCase()} in ${channel.country.toUpperCase()}, but Medusa already has that country in ${home.currency_code.toUpperCase()}. A country can be in one region only.`
        ),
        `Channel ${channel.slug}`
      )
      continue
    }
    const configured = REGIONS.find(
      (r) => r.name === home?.name || r.countries.includes(channel.country)
    )
    let region = configured ?? newRegions.find((r) => r.countries.includes(channel.country))
    if (!region) {
      region = {
        key: `saleor-${channel.country}`,
        name: home?.name ?? `${channel.country.toUpperCase()} (${channel.currency.toUpperCase()})`,
        currency: channel.currency,
        countries: [channel.country],
        taxInclusive: true,
        paymentProviders: ["pp_system_default"],
      }
      newRegions.push(region)
    }
    newChannels.push({
      handle: channel.slug,
      name: channel.name,
      description: `Saleor channel ${channel.slug}`,
      region: region.key,
      stockLocations: [],
    })
  }

  const newLocations: StockLocationConfig[] = warehouses
    .filter((w) => settings.warehouses[w.id] === "new")
    .filter((w) => !STOCK_LOCATIONS.some((l) => l.name === locationName(w)))
    .map((w) => ({
      key: `saleor-${w.id}`,
      name: locationName(w),
      address: {
        address_1: w.street || w.name,
        city: w.city,
        country_code: w.country.toUpperCase(),
      },
    }))

  await syncStoreTopology(container, {
    channels: [...CHANNELS, ...newChannels],
    regions: [...REGIONS, ...newRegions],
    locations: [...STOCK_LOCATIONS, ...newLocations],
  })
  report.add("created", newChannels.length)
  if (newChannels.length) {
    report.warn(
      `New channels show on the storefront after they are added to channels/config.ts and STOREFRONT_CHANNELS: ${newChannels.map((c) => c.handle).join(", ")}.`
    )
  }

  // Each channel sells from the locations its Saleor warehouses map to.
  const locationIds = await resolveLocations(ctx)
  const salesChannel = await findSalesChannels(container)
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: ["id", "sales_channels.id"],
  })
  for (const [warehouseId, locationId] of locationIds) {
    const linked = new Set(
      (locations.find((l) => l.id === locationId) as any)?.sales_channels?.map(
        (c: any) => c?.id
      )
    )
    const served = warehouses.find((w) => w.id === warehouseId)!.channels
    const add = channels
      .filter((c) => served.includes(c.slug))
      .flatMap((c) => salesChannel(c.slug)?.id ?? [])
      .filter((id) => !linked.has(id))
    if (add.length) {
      await linkSalesChannelsToStockLocationWorkflow(container).run({
        input: { id: locationId, add },
      })
      add.forEach((id) => linked.add(id))
      ;(locations.find((l) => l.id === locationId) as any).sales_channels = [
        ...linked,
      ].map((id) => ({ id }))
    }
  }
  for (const channel of channels) {
    if (!warehouses.some((w) => locationIds.has(w.id) && w.channels.includes(channel.slug))) {
      report.warn(
        "No imported warehouse sells to this channel, so its products will show as out of stock.",
        `Channel ${channel.slug}`
      )
    }
  }
}
