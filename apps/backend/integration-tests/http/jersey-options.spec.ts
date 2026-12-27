import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { setStaffAccess } from "../../src/lib/staff-access/access"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("size guide and personalisation", () => {
      let container: any
      let store: any, owner: any, limited: any
      let home: any, scarf: any, elsewhere: any
      let regionId: string

      /** Status and message of a refused request. */
      const refusal = (promise: Promise<any>) =>
        promise.then(
          (r) => [r.status, "accepted"],
          (e) => [e.response?.status, e.response?.data?.message]
        )
      const size = (product: any, title: string) =>
        product.variants.find((v: any) => v.title === title).id
      const newCart = async () =>
        (await api.post("/store/carts", { region_id: regionId }, store)).data.cart
      const getCart = async (id: string) =>
        (await api.get(`/store/carts/${id}`, store)).data.cart
      const print = (cart_id: string, over = {}) =>
        api.post(
          "/store/personalised-items",
          {
            cart_id,
            variant_id: size(home, "M"),
            quantity: 1,
            name: "ASHA",
            number: "07",
            ...over,
          },
          store
        )
      const admin = (path: string, body: any) =>
        api.post(`/admin/jersey-options/${path}`, body, owner)
      const offer = async (product: any) =>
        (await api.get(`/store/jersey-options/${product.id}`, store)).data
      const lines = (cart: any) =>
        cart.items
          .map((i: any) => [
            i.variant_title,
            i.quantity,
            i.unit_price,
            i.metadata?.personalisation?.name ?? null,
          ])
          .sort((a: any[], b: any[]) => a[2] - b[2])

      const adults = (over = {}) => ({
        name: "Adult jerseys",
        measurements: [{ label: "Chest", help: "Around the chest" }],
        rows: [{ size: "M", values: ["1-2"] }],
        note: null,
        is_default: true,
        ...over,
      })

      beforeEach(async () => {
        container = getContainer()
        const profile = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles({ name: "Default", type: "default" })
        await syncStoreTopology(container)
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const one = async (entity: string, fields: string[], filters = {}) =>
          (await query.graph({ entity, fields, filters })).data[0]
        regionId = (await one("region", ["id"])).id
        const key = await one("api_key", ["token", "sales_channels.id"], {
          title: "Storefront: main",
        })
        const main = key.sales_channels[0]
        store = { headers: { "x-publishable-api-key": key.token } }
        const other = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Elsewhere" })

        const staff = async (email: string, access: any) => {
          const user = await container
            .resolve(Modules.USER)
            .createUsers({ email })
          await setStaffAccess(container, [{ email, ...access }])
          const token = generateJwtToken(
            {
              actor_id: user.id,
              actor_type: "user",
              auth_identity_id: `auth_${email}`,
              app_metadata: { user_id: user.id },
            },
            {
              secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
                .projectConfig.http.jwtSecret,
              expiresIn: "1h",
            }
          )
          return { headers: { authorization: `Bearer ${token}` } }
        }
        owner = await staff("owner@jpn.test", {
          full_access: true,
          sales_channel_ids: [],
        })
        limited = await staff("shop@jpn.test", {
          full_access: false,
          sales_channel_ids: [main.id],
        })

        const product = (
          title: string,
          channel: string,
          prices: Record<string, number>
        ) => ({
          title,
          status: "published" as const,
          shipping_profile_id: profile.id,
          options: [{ title: "Size", values: Object.keys(prices) }],
          sales_channels: [{ id: channel }],
          variants: Object.entries(prices).map(([name, amount]) => ({
            title: name,
            sku: `${title}-${name}`,
            manage_inventory: true,
            options: { Size: name },
            prices: [{ amount, currency_code: "npr" }],
          })),
        })
        const { result } = await createProductsWorkflow(container).run({
          input: {
            products: [
              product("Home", main.id, { M: 1000, L: 1100 }),
              product("Scarf", main.id, { One: 300 }),
              product("Elsewhere", other.id, { M: 1000 }),
            ],
          },
        })
        ;[home, scarf, elsewhere] = result

        // Five of each size.
        const location = await one("stock_location", ["id"])
        const { data: variants } = await query.graph({
          entity: "product_variant",
          fields: ["id", "inventory_items.inventory_item_id"],
          filters: { product_id: result.map((p: any) => p.id) },
        })
        await container.resolve(Modules.INVENTORY).createInventoryLevels(
          variants.map((v: any) => ({
            inventory_item_id: v.inventory_items[0].inventory_item_id,
            location_id: location.id,
            stocked_quantity: 5,
          }))
        )
      })

      const turnOn = async () => {
        await admin("settings", { print_charge: 250, print_note: "No returns" })
        await admin("products", {
          product_ids: [home.id, elsewhere.id],
          personalise: true,
        })
      }

      it("offers printing once it is on and has a price", async () => {
        const cart = await newCart()
        await admin("products", { product_ids: [home.id], personalise: true })
        expect((await offer(home)).print).toBeNull()
        expect(await refusal(print(cart.id))).toEqual([
          400,
          expect.stringContaining("can't be printed"),
        ])

        await turnOn()
        expect((await offer(home)).print).toEqual({
          charge: 250,
          note: "No returns",
        })
        expect((await offer(scarf)).print).toBeNull()
        expect(
          await refusal(print(cart.id, { variant_id: size(scarf, "One") }))
        ).toEqual([400, expect.stringContaining("can't be printed")])
      })

      it("charges for the print and keeps it apart", async () => {
        await turnOn()
        const { id } = await newCart()
        await api.post(
          `/store/carts/${id}/line-items`,
          { variant_id: size(home, "M"), quantity: 1 },
          store
        )
        await print(id)
        await print(id)
        await print(id, { name: "बिना", number: "" })
        expect(lines(await getCart(id))).toEqual([
          ["M", 1, 1000, null],
          ["M", 2, 1250, "ASHA"],
          ["M", 1, 1250, "बिना"],
        ])
        // Five in stock, and four are in the bag.
        expect((await refusal(print(id, { quantity: 6 })))[0]).toBe(400)
      })

      it("keeps the price and print when the quantity changes", async () => {
        await turnOn()
        const { id } = await newCart()
        await print(id)
        const [line] = (await getCart(id)).items
        const path = `/store/carts/${id}/line-items/${line.id}`
        await api.post(path, { quantity: 3 }, store)
        const [changed] = (await getCart(id)).items
        expect(changed).toMatchObject({
          quantity: 3,
          unit_price: 1250,
          metadata: {
            personalisation: { name: "ASHA", number: "07", charge: 250 },
          },
        })
        expect(
          await refusal(api.post(path, { quantity: 1, metadata: {} }, store))
        ).toEqual([400, expect.stringContaining("can't be changed")])
        await api.delete(path, store)
        expect((await getCart(id)).items).toEqual([])
      })

      it("can't be used to get a print for free", async () => {
        await turnOn()
        const { id } = await newCart()
        const free = {
          variant_id: size(home, "M"),
          quantity: 1,
          metadata: { personalisation: { name: "ASHA", number: "7" } },
        }
        const refused = [400, expect.stringContaining("this way")]
        expect(
          await refusal(api.post(`/store/carts/${id}/line-items`, free, store))
        ).toEqual(refused)
        expect(
          await refusal(
            api.post(
              "/store/carts",
              { region_id: regionId, items: [free] },
              store
            )
          )
        ).toEqual(refused)
        expect(await refusal(print(id, { name: "", number: "" }))).toEqual([
          400,
          "Add a name or a number to print",
        ])
        expect(await refusal(print(id, { number: "123" }))).toEqual([
          400,
          "Check the number",
        ])
        expect(
          await refusal(print(id, { variant_id: size(elsewhere, "M") }))
        ).toEqual([400, "This size is not on sale"])
      })

      it("shows a product's own size guide, or the default one", async () => {
        expect((await offer(home)).size_guide).toBeNull()
        await admin("size-guides", adults())
        expect((await offer(home)).size_guide.name).toBe("Adult jerseys")
        // It says nothing about a scarf.
        expect((await offer(scarf)).size_guide).toBeNull()

        const {
          data: { id },
        } = await admin("size-guides", adults({ name: "Slim fit" }))
        const guides = async () =>
          (await api.get("/admin/jersey-options", owner)).data.size_guides.map(
            (g: any) => [g.name, g.is_default]
          )
        expect(await guides()).toEqual([
          ["Adult jerseys", false],
          ["Slim fit", true],
        ])
        await admin(
          `size-guides/${id}`,
          adults({ name: "Slim", is_default: false })
        )
        expect((await offer(home)).size_guide).toBeNull()
        await admin("products", { product_ids: [home.id], size_guide_id: id })
        expect((await offer(home)).size_guide.name).toBe("Slim")
        await api.delete(`/admin/jersey-options/size-guides/${id}`, owner)
        expect((await offer(home)).size_guide).toBeNull()
      })

      it("refuses unfinished tables and limited staff", async () => {
        expect(
          await refusal(
            admin("size-guides", adults({ rows: [{ size: "M", values: [""] }] }))
          )
        ).toEqual([400, "Size M: fill in every measurement"])
        expect(
          (await refusal(api.get("/admin/jersey-options", limited)))[0]
        ).toBe(403)
      })
    })
  },
})
