import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"
import { setStaffAccess } from "../../src/lib/staff-access/access"

jest.setTimeout(120_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("stock by channel", () => {
      let headers: Record<string, string>
      let main: any, pokhara: any, empty: any
      let newroad: any, lakeside: any

      const get = async (query: Record<string, unknown>) =>
        (await api.get("/admin/channel-stock", { headers, params: query })).data
      const rows = (data: any) =>
        data.items.map((i: any) => [i.sku, i.stocked, i.reserved, i.available])

      beforeEach(async () => {
        const container = getContainer()
        const {
          result: [m, p, e],
        } = await createSalesChannelsWorkflow(container).run({
          input: {
            salesChannelsData: [
              { name: "Main" },
              { name: "Pokhara" },
              { name: "Empty" },
            ],
          },
        })
        ;[main, pokhara, empty] = [m, p, e]
        const { result: locations } = await createStockLocationsWorkflow(
          container
        ).run({
          input: { locations: [{ name: "Newroad" }, { name: "Pokhara shop" }] },
        })
        ;[newroad, lakeside] = locations
        // Main sells from both locations, Pokhara only from its own.
        for (const [id, add] of [
          [newroad.id, [main.id]],
          [lakeside.id, [main.id, pokhara.id]],
        ] as const) {
          await linkSalesChannelsToStockLocationWorkflow(container).run({
            input: { id, add: [...add] },
          })
        }

        const [profile] = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles([{ name: "Test", type: "default" }])
        const product = (title: string, skus: string[], channels: any[]) => ({
          title,
          status: "published" as const,
          shipping_profile_id: profile.id,
          options: [{ title: "Size", values: skus }],
          sales_channels: channels.map(({ id }) => ({ id })),
          variants: skus.map((sku, variant_rank) => ({
            title: sku.split("-")[1],
            sku,
            variant_rank,
            manage_inventory: true,
            options: { Size: sku },
            prices: [],
          })),
        })
        await createProductsWorkflow(container).run({
          input: {
            products: [
              product("Home 100% jersey", ["HOME-S", "HOME-M"], [main, pokhara]),
              product("Away jersey", ["AWAY-S"], [main]),
              product("Local scarf", ["SCARF-1"], [pokhara]),
            ],
          },
        })

        const inventory = container.resolve(Modules.INVENTORY)
        const items = await inventory.listInventoryItems({})
        const level = (sku: string, location: any, stocked_quantity: number) => ({
          inventory_item_id: items.find((i) => i.sku === sku)!.id,
          location_id: location.id,
          stocked_quantity,
        })
        await inventory.createInventoryLevels([
          level("HOME-S", newroad, 5),
          level("HOME-S", lakeside, 3),
          level("HOME-M", newroad, 2),
          level("HOME-M", lakeside, 0),
          level("AWAY-S", lakeside, 4),
          level("SCARF-1", lakeside, 7),
        ])
        await inventory.createReservationItems([
          {
            inventory_item_id: items.find((i) => i.sku === "HOME-S")!.id,
            location_id: lakeside.id,
            quantity: 1,
          },
        ])

        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "pokhara@jpn.test" })
        await setStaffAccess(container, [
          {
            email: user.email,
            full_access: false,
            sales_channel_ids: [pokhara.id],
          },
        ])
        const token = generateJwtToken(
          {
            actor_id: user.id,
            actor_type: "user",
            auth_identity_id: "auth_test",
            app_metadata: { user_id: user.id },
          },
          {
            secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
              .projectConfig.http.jwtSecret as string,
            expiresIn: "1h",
          }
        )
        headers = { authorization: `Bearer ${token}` }
      })

      it("counts only the channel's products and locations", async () => {
        // Limited staff may look at every channel's stock.
        const all = await get({ sales_channel_id: main.id })
        expect(rows(all)).toEqual([
          ["AWAY-S", 4, 0, 4],
          ["HOME-S", 8, 1, 7],
          ["HOME-M", 2, 0, 2],
        ])
        expect(all.items[1].by_location).toEqual({
          [newroad.id]: 5,
          [lakeside.id]: 3,
        })
        expect(all).toMatchObject({
          count: 3,
          totals: { stocked: 14, reserved: 1, available: 13 },
          not_in_channel: 1,
        })

        const own = await get({ sales_channel_id: pokhara.id })
        expect(rows(own)).toEqual([
          ["HOME-S", 3, 1, 2],
          ["HOME-M", 0, 0, 0],
          ["SCARF-1", 7, 0, 7],
        ])
        expect(own.locations).toEqual([
          { id: lakeside.id, name: "Pokhara shop" },
        ])
        expect(own.not_in_channel).toBe(1)
      })

      it("filters by stock and search, and pages", async () => {
        const skus = async (query: Record<string, unknown>) =>
          (await get({ sales_channel_id: pokhara.id, ...query })).items.map(
            (i: any) => i.sku
          )
        expect(await skus({ stock: "in_stock" })).toEqual(["HOME-S", "SCARF-1"])
        expect(await skus({ stock: "out_of_stock" })).toEqual(["HOME-M"])
        expect(await skus({ q: "jersey home-m" })).toEqual(["HOME-M"])
        expect(await skus({ q: "100%" })).toEqual(["HOME-S", "HOME-M"])
        expect(await skus({ q: "%" })).toEqual(["HOME-S", "HOME-M"])
        const second = await get({
          sales_channel_id: pokhara.id,
          limit: 1,
          offset: 1,
        })
        expect(rows(second)).toEqual([["HOME-M", 0, 0, 0]])
        expect(second.count).toBe(3)
      })

      it("answers for channels without stock and refuses bad requests", async () => {
        expect(await get({ sales_channel_id: empty.id })).toMatchObject({
          locations: [],
          items: [],
          count: 0,
          totals: { stocked: 0, reserved: 0, available: 0 },
          not_in_channel: 0,
        })
        const status = (params: Record<string, unknown>) =>
          get(params).catch((e) => e.response.status)
        expect(await status({ sales_channel_id: "sc_missing" })).toBe(404)
        expect(await status({})).toBe(400)
        expect(await status({ sales_channel_id: main.id, stock: "x" })).toBe(400)
      })
    })
  },
})
