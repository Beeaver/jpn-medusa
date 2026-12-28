import { randomUUID } from "crypto"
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
    describe("in-store sales", () => {
      let container: any
      let owner: any, limited: any, nobody: any
      let newroad: any, pokhara: any
      let variants: Record<string, { id: string; item: string }>

      const as = (user: { id: string; email: string }) => ({
        headers: {
          authorization: `Bearer ${generateJwtToken(
            {
              actor_id: user.id,
              actor_type: "user",
              auth_identity_id: `auth_${user.id}`,
              app_metadata: { user_id: user.id },
            },
            {
              secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
                .projectConfig.http.jwtSecret,
              expiresIn: "1h",
            }
          )}`,
        },
      })
      const failure = (promise: Promise<any>) =>
        promise.then(
          () => Promise.reject(new Error("This should have failed")),
          (e) => [e.response?.status, e.response?.data?.message]
        )
      const stock = async (sku: string, shop: any) => {
        const [level] = await container
          .resolve(Modules.INVENTORY)
          .listInventoryLevels({
            inventory_item_id: variants[sku].item,
            location_id: shop.id,
          })
        return Number(level.stocked_quantity)
      }
      const sale = (shop: any, changes: Record<string, unknown> = {}) => ({
        id: randomUUID(),
        shop_id: shop.id,
        items: [{ variant_id: variants["HOME-M"].id, quantity: 2 }],
        payments: [{ method: "cash", amount: 3000 }],
        ...changes,
      })
      const record = async (body: any, who = owner) =>
        (await api.post("/admin/in-store-sales", body, who)).data
      const today = async (shop: any, who = owner) =>
        (await api.get(`/admin/in-store-sales?shop_id=${shop.id}`, who)).data

      beforeEach(async () => {
        container = getContainer()
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const [profile] = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles([{ name: "Default", type: "default" }])
        await syncStoreTopology(container)

        // The website sells from both shops; Pokhara also has its own channel.
        const own = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Pokhara Store" })
        const { data: locations } = await query.graph({
          entity: "stock_location",
          fields: ["id", "name"],
        })
        const at = (name: string) =>
          locations.find((l: any) => l.name.startsWith(name))
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.SALES_CHANNEL]: { sales_channel_id: own.id },
          [Modules.STOCK_LOCATION]: { stock_location_id: at("Pokhara").id },
        })
        const { data: channels } = await query.graph({
          entity: "sales_channel",
          fields: ["id", "name"],
        })
        const web = channels.find(
          (c: any) => c.name === "Jersey Pasal Nepal Web"
        )
        newroad = { ...at("Newroad"), channel: web }
        pokhara = { ...at("Pokhara"), channel: own }

        const price = (amount: number) => [{ currency_code: "npr", amount }]
        await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Home jersey",
                status: "published",
                shipping_profile_id: profile.id,
                sales_channels: [{ id: web.id }],
                options: [{ title: "Size", values: ["M", "L"] }],
                variants: [
                  {
                    title: "M",
                    variant_rank: 0,
                    sku: "HOME-M",
                    barcode: "890100",
                    options: { Size: "M" },
                    manage_inventory: true,
                    prices: price(1500),
                  },
                  {
                    title: "L",
                    variant_rank: 1,
                    sku: "HOME-L",
                    options: { Size: "L" },
                    manage_inventory: true,
                    prices: [],
                  },
                ],
              },
              {
                title: "Old scarf",
                status: "draft",
                shipping_profile_id: profile.id,
                options: [{ title: "Size", values: ["One"] }],
                variants: [
                  {
                    title: "One",
                    sku: "SCARF",
                    options: { Size: "One" },
                    manage_inventory: true,
                    prices: price(500),
                  },
                ],
              },
            ],
          } as any,
        })
        const { data } = await query.graph({
          entity: "product_variant",
          fields: ["id", "sku", "inventory_items.inventory_item_id"],
        })
        variants = Object.fromEntries(
          data.map((v: any) => [
            v.sku,
            { id: v.id, item: v.inventory_items[0].inventory_item_id },
          ])
        )
        await container.resolve(Modules.INVENTORY).createInventoryLevels(
          [
            ["HOME-M", newroad, 5],
            ["HOME-M", pokhara, 3],
            ["HOME-L", newroad, 1],
            ["SCARF", pokhara, 1],
          ].map(([sku, shop, stocked_quantity]: any) => ({
            inventory_item_id: variants[sku].item,
            location_id: shop.id,
            stocked_quantity,
          }))
        )

        const [o, l, n] = await container.resolve(Modules.USER).createUsers([
          { email: "owner@jpn.test", first_name: "Asha", last_name: "Rai" },
          { email: "pokhara@jpn.test" },
          { email: "new@jpn.test" },
        ])
        await setStaffAccess(container, [
          { email: o.email, full_access: true, sales_channel_ids: [] },
          { email: l.email, full_access: false, sales_channel_ids: [own.id] },
        ])
        ;[owner, limited, nobody] = [o, l, n].map(as)
      })

      it("offers each person the shops of their channels", async () => {
        const shops = async (who: any) =>
          (await api.get("/admin/in-store-sales/shops", who)).data.shops.map(
            (s: any) => [s.id, s.channel.id]
          )
        expect(await shops(owner)).toEqual([
          [newroad.id, newroad.channel.id],
          [pokhara.id, pokhara.channel.id],
        ])
        expect(await shops(limited)).toEqual([[pokhara.id, pokhara.channel.id]])
        expect(await shops(nobody)).toEqual([])
      })

      it("finds products by name, size and code, with the shop's stock", async () => {
        const search = async (shop: any, q = "") =>
          (
            await api.get(
              `/admin/in-store-sales/products?shop_id=${shop.id}&q=${encodeURIComponent(q)}`,
              owner
            )
          ).data.products
        const [home] = await search(newroad, "l jersey")
        expect(home.variants).toEqual([
          expect.objectContaining({
            title: "M",
            price: 1500,
            available: 5,
            codes: ["HOME-M", "890100"],
          }),
          expect.objectContaining({ title: "L", price: null, available: 1 }),
        ])
        expect((await search(pokhara, "890100"))[0].variants[0].available).toBe(3)
        // A draft can be sold only where it is on the shelf.
        const titles = async (shop: any) =>
          (await search(shop)).map((p: any) => p.title)
        expect(await titles(newroad)).toEqual(["Home jersey"])
        expect(await titles(pokhara)).toEqual(["Home jersey", "Old scarf"])
        expect(await search(newroad, "100%")).toEqual([])
      })

      it("makes a paid, delivered order and takes the shop's stock", async () => {
        const { sale: done } = await record(
          sale(pokhara, {
            payments: [
              { method: "cash", amount: 1000 },
              { method: "phonepay", amount: 2000 },
            ],
            customer: { name: "Bina", phone: "9800000000" },
          }),
          limited
        )
        expect(done.total).toBe(3000)
        expect(await stock("HOME-M", pokhara)).toBe(1)
        expect(await stock("HOME-M", newroad)).toBe(5)

        const { order } = (
          await api.get(
            `/admin/orders/${done.order_id}?fields=%2Bsales_channel_id,*payment_collections.payments,*shipping_address`,
            limited
          )
        ).data
        expect(order).toMatchObject({
          display_id: done.display_id,
          status: "completed",
          payment_status: "captured",
          fulfillment_status: "delivered",
          sales_channel_id: pokhara.channel.id,
          total: 3000,
          summary: { pending_difference: 0, paid_total: 3000 },
          shipping_address: { first_name: "Bina", phone: "9800000000" },
        })
        expect(
          order.payment_collections[0].payments
            .map((p: any) => [p.provider_id, p.amount])
            .sort()
        ).toEqual([
          ["pp_cash_shop", 1000],
          ["pp_phonepay_shop", 2000],
        ])

        expect(await today(pokhara, limited)).toMatchObject({
          total: 3000,
          by_method: [
            { method: "cash", amount: 1000 },
            { method: "phonepay", amount: 2000 },
          ],
          sales: [
            {
              display_id: done.display_id,
              canceled: false,
              items: ["2 × Home jersey, M"],
              sold_by: "pokhara@jpn.test",
            },
          ],
        })
        expect((await today(newroad)).sales).toEqual([])
      })

      it("records a bag once, however often it is sent", async () => {
        const body = sale(newroad)
        const results = await Promise.all([record(body), record(body)])
        results.push(await record({ ...body, allow_short: true }))
        expect(new Set(results.map((r) => r.sale.order_id)).size).toBe(1)
        expect(await stock("HOME-M", newroad)).toBe(3)

        const [status, message] = await failure(
          record({ ...body, items: [{ ...body.items[0], quantity: 1 }], payments: [{ method: "cash", amount: 1500 }] })
        )
        expect(status).toBe(400)
        expect(message).toContain("already recorded")
      })

      it("asks before selling more than the count, and never goes below zero", async () => {
        // One is set aside for a website order.
        await container.resolve(Modules.INVENTORY).createReservationItems([
          {
            inventory_item_id: variants["HOME-M"].item,
            location_id: pokhara.id,
            quantity: 2,
          },
        ])
        const body = sale(pokhara)
        expect(await record(body)).toEqual({
          sale: null,
          short: [{ variant_id: variants["HOME-M"].id, available: 1 }],
        })
        expect(await stock("HOME-M", pokhara)).toBe(3)

        const { sale: done } = await record({ ...body, allow_short: true })
        expect(await stock("HOME-M", pokhara)).toBe(2)
        // Undoing puts back the one that was taken, not both.
        await api.post(`/admin/in-store-sales/${done.order_id}/undo`, {}, owner)
        expect(await stock("HOME-M", pokhara)).toBe(3)
      })

      it("uses the price staff typed, and refuses a payment that doesn't add up", async () => {
        const items = [
          { variant_id: variants["HOME-M"].id, quantity: 1, unit_price: 1200 },
          { variant_id: variants["HOME-L"].id, quantity: 1, unit_price: 1400 },
        ]
        const pay = (amount: number) => [{ method: "esewa", amount }]
        const { sale: done } = await record(
          sale(newroad, { items, payments: pay(2600) })
        )
        const { order } = (await api.get(`/admin/orders/${done.order_id}`, owner)).data
        expect(
          order.items.map((i: any) => [i.unit_price, i.compare_at_unit_price]).sort()
        ).toEqual([
          [1200, 1500],
          [1400, null],
        ])

        expect(
          (await failure(record(sale(newroad, { payments: pay(2999) }))))[1]
        ).toContain("The items cost 3000 and the payment is 2999")
        expect(
          (
            await failure(
              record(
                sale(newroad, {
                  items: [{ variant_id: variants["HOME-L"].id, quantity: 1 }],
                  payments: pay(1),
                })
              )
            )
          )[1]
        ).toContain("has no price")
        expect(await stock("HOME-M", newroad)).toBe(4)
      })

      it("undoes a sale: stock back, money back, order cancelled", async () => {
        const { sale: done } = await record(
          sale(newroad, {
            payments: [
              { method: "cash", amount: 1000 },
              { method: "bank", amount: 2000 },
            ],
          })
        )
        const undo = () =>
          api.post(`/admin/in-store-sales/${done.order_id}/undo`, {}, owner)
        await undo()
        await undo()
        expect(await stock("HOME-M", newroad)).toBe(5)
        const { order } = (await api.get(`/admin/orders/${done.order_id}`, owner)).data
        expect(order).toMatchObject({
          status: "canceled",
          payment_status: "refunded",
          fulfillment_status: "canceled",
          summary: { pending_difference: 0 },
        })
        expect(await today(newroad)).toMatchObject({
          total: 0,
          by_method: [],
          sales: [{ canceled: true, total: 3000 }],
        })
      })

      it("leaves nothing behind when a step fails", async () => {
        const orders = container.resolve(Modules.ORDER)
        const spy = jest
          .spyOn(Object.getPrototypeOf(orders), "registerDelivery")
          .mockRejectedValue(new Error("Database gone"))
        const body = sale(newroad)
        await failure(record(body))
        spy.mockRestore()
        expect(await stock("HOME-M", newroad)).toBe(5)
        expect((await today(newroad)).sales).toEqual([])
        expect((await api.get("/admin/orders", owner)).data.count).toBe(0)
        // The same bag can still be recorded.
        expect((await record(body)).sale.total).toBe(3000)
        expect(await stock("HOME-M", newroad)).toBe(3)
      })

      it("keeps limited staff to their own shop", async () => {
        const { sale: other } = await record(sale(newroad))
        for (const request of [
          () => record(sale(newroad), limited),
          () => record(sale(pokhara), nobody),
          () => today(newroad, limited),
          () => api.get(`/admin/in-store-sales/products?shop_id=${newroad.id}`, limited),
          () => api.post(`/admin/in-store-sales/${other.order_id}/undo`, {}, limited),
        ]) {
          expect((await failure(request()))[0]).toBe(404)
        }
        expect(await stock("HOME-M", newroad)).toBe(3)
      })

      it("does not let the website use the shop's payment methods", async () => {
        const payments = container.resolve(Modules.PAYMENT)
        const collection = await payments.createPaymentCollections({
          currency_code: "npr",
          amount: 100,
        })
        await expect(
          payments.createPaymentSession(collection.id, {
            provider_id: "pp_cash_shop",
            currency_code: "npr",
            amount: 100,
            data: { at_the_counter: true },
          })
        ).rejects.toThrow("only for sales recorded in the shop")
      })
    })
  },
})
