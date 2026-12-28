import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import type { StaffScope } from "../staff-access/access"
import type { Shop } from "./shared"

type LinkedChannel = { id: string; name: string; locations: number }

/**
 * The channel a shop's own sales belong to. The website's channel sells from
 * every shop, so the channel with the fewest locations is the shop's own. A
 * shop without one of its own uses the store's default channel.
 */
export function channelOfShop<T extends LinkedChannel>(
  channels: T[],
  defaultId?: string | null
): T | undefined {
  return [...channels].sort(
    (a, b) =>
      a.locations - b.locations ||
      Number(b.id === defaultId) - Number(a.id === defaultId) ||
      a.name.localeCompare(b.name)
  )[0]
}

/** The shops somebody may sell from. No scope means everything. */
export async function listShops(
  container: MedusaContainer,
  scope?: StaffScope
): Promise<Shop[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: channels }, { data: stores }] = await Promise.all([
    query.graph({
      entity: "sales_channel",
      fields: ["id", "name", "stock_locations.id", "stock_locations.name"],
    }),
    query.graph({ entity: "store", fields: ["default_sales_channel_id"] }),
  ])

  const shops = new Map<string, { name: string; channels: LinkedChannel[] }>()
  for (const channel of channels) {
    const linked: ({ id: string; name: string } | null)[] =
      channel.stock_locations ?? []
    const locations = linked.flatMap((l) => (l ? [l] : []))
    for (const { id, name } of locations) {
      const shop = shops.get(id) ?? { name, channels: [] }
      shop.channels.push({
        id: channel.id,
        name: channel.name,
        locations: locations.length,
      })
      shops.set(id, shop)
    }
  }

  return [...shops]
    .map(([id, shop]) => {
      const channel = channelOfShop(
        shop.channels,
        stores[0]?.default_sales_channel_id
      )!
      return { id, name: shop.name, channel: { id: channel.id, name: channel.name } }
    })
    .filter(
      ({ channel }) =>
        !scope || scope.full || scope.channelIds.includes(channel.id)
    )
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function getShop(
  container: MedusaContainer,
  id: string,
  scope?: StaffScope
): Promise<Shop> {
  const shop = (await listShops(container, scope)).find((s) => s.id === id)
  if (!shop) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "You can't record sales for this shop"
    )
  }
  return shop
}
