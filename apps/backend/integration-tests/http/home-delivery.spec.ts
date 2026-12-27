import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  deleteShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows"
import { STOCK_LOCATIONS } from "../../src/lib/channels/config"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import addPokharaDelivery from "../../src/migration-scripts/pokhara-home-delivery"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("home delivery from each shop", () => {
      const HOME = [
        ["inside-valley", 150],
        ["outside-valley", 250],
      ]
      let container: any, store: any, regionId: string
      let variants: Record<string, string>

      /** What each shop charges, by option code. */
      const listByShop = async () => {
        const { data } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "stock_location",
            fields: [
              "name",
              "fulfillment_sets.type",
              "fulfillment_sets.service_zones.shipping_options.type.code",
              "fulfillment_sets.service_zones.shipping_options.prices.amount",
            ],
          })
        return Object.fromEntries(
          data.map((location: any) => [
            location.name,
            location.fulfillment_sets
              .filter((set: any) => set.type === "shipping")
              .flatMap((set: any) => set.service_zones)
              .flatMap((zone: any) => zone.shipping_options)
              .map((o: any) => [o.type.code, o.prices[0].amount])
              .sort(),
          ])
        )
      }

      /** Codes a bag with these products can choose from. */
      const offered = async (...skus: string[]) => {
        const { data } = await api.post(
          "/store/carts",
          {
            region_id: regionId,
            items: skus.map((sku) => ({ variant_id: variants[sku], quantity: 1 })),
          },
          store
        )
        const { data: options } = await api.get(
          `/store/shipping-options?cart_id=${data.cart.id}`,
          store
        )
        return options.shipping_options
          .filter((o: any) => !o.insufficient_inventory)
          .map((o: any) => [o.type.code, o.amount])
          .sort()
      }

      beforeEach(async () => {
        container = getContainer()
        const [profile] = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles([{ name: "Default", type: "default" }])
        await syncStoreTopology(container)

        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const { data: channels } = await query.graph({
          entity: "sales_channel",
          fields: ["id", "stock_locations.id", "stock_locations.name"],
        })
        const main = channels.find((c: any) => c.stock_locations?.length === 2)
        const { data: keys } = await query.graph({
          entity: "api_key",
          fields: ["token", "type", "sales_channels.id"],
        })
        store = {
          headers: {
            "x-publishable-api-key": keys.find(
              (k: any) =>
                k.type === "publishable" &&
                k.sales_channels.some((c: any) => c.id === main.id)
            ).token,
          },
        }
        const { data: regions } = await query.graph({
          entity: "region",
          fields: ["id"],
        })
        regionId = regions[0].id

        const skus = ["NEWROAD", "POKHARA", "BOTH"]
        const { result: products } = await createProductsWorkflow(container).run({
          input: {
            products: skus.map((sku) => ({
              title: sku,
              status: "published" as const,
              shipping_profile_id: profile.id,
              options: [{ title: "Size", values: ["M"] }],
              sales_channels: [{ id: main.id }],
              variants: [
                {
                  title: "M",
                  sku,
                  manage_inventory: true,
                  options: { Size: "M" },
                  prices: [{ currency_code: "npr", amount: 1500 }],
                },
              ],
            })),
          },
        })
        variants = Object.fromEntries(
          products.map((p: any) => [p.title, p.variants[0].id])
        )

        const inventory = container.resolve(Modules.INVENTORY)
        const items = await inventory.listInventoryItems({})
        await inventory.createInventoryLevels(
          skus.flatMap((sku) =>
            main.stock_locations.map((location: any) => ({
              inventory_item_id: items.find((i: any) => i.sku === sku).id,
              location_id: location.id,
              stocked_quantity:
                sku === "BOTH" || location.name.toUpperCase().startsWith(sku)
                  ? 5
                  : 0,
            }))
          )
        )
      })

      it("offers it from whichever shop has the whole bag", async () => {
        expect(await offered("NEWROAD")).toEqual([...HOME, ["pickup-kathmandu", 0]])
        expect(await offered("POKHARA")).toEqual([...HOME, ["pickup-pokhara", 0]])
        expect(await offered("POKHARA", "BOTH")).toEqual([
          ...HOME,
          ["pickup-pokhara", 0],
        ])
        // The storefront shows options with the same code once.
        expect(await offered("BOTH")).toEqual([
          HOME[0],
          HOME[0],
          HOME[1],
          HOME[1],
          ["pickup-kathmandu", 0],
          ["pickup-pokhara", 0],
        ])
        // Nobody can send a bag that is split between the shops.
        expect(await offered("NEWROAD", "POKHARA")).toEqual([])
      })

      it("is added once to a store whose Pokhara shop had only pickup", async () => {
        const both = { "Newroad, Kathmandu": HOME, Pokhara: HOME }
        expect(await listByShop()).toEqual(both)
        await addPokharaDelivery({ container })
        expect(await listByShop()).toEqual(both)

        // Back to how the store was before.
        const fulfillment = container.resolve(Modules.FULFILLMENT)
        const pokhara = STOCK_LOCATIONS.find(({ key }) => key === "pokhara")!
        const [set] = await fulfillment.listFulfillmentSets(
          { name: `Delivery from ${pokhara.name}` },
          { relations: ["service_zones.shipping_options"] }
        )
        await deleteShippingOptionsWorkflow(container).run({
          input: {
            ids: set.service_zones[0].shipping_options.map((o: any) => o.id),
          },
        })
        await container
          .resolve(ContainerRegistrationKeys.LINK)
          .delete({ [Modules.FULFILLMENT]: { fulfillment_set_id: set.id } })
        await fulfillment.deleteFulfillmentSets([set.id])
        expect(await listByShop()).toEqual({ ...both, Pokhara: [] })

        await addPokharaDelivery({ container })
        await addPokharaDelivery({ container })
        expect(await listByShop()).toEqual(both)
      })
    })
  },
})
