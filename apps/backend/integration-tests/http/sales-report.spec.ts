import { randomUUID } from "crypto"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { dayInNepal } from "../../src/lib/in-store-sales/shared"
import { setStaffAccess } from "../../src/lib/staff-access/access"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("sales report", () => {
      let container: any
      let owner: any, limited: any, nobody: any
      let web: any, own: any, shop: any, variant: string

      const as = (user: { id: string }) => ({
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
      const report = async (query: string, who = owner) =>
        (await api.get(`/admin/sales-report?${query}`, who)).data
      const chosen = async (query: string, who = owner) =>
        (await report(query, who)).periods.at(-1)

      /** An order of jerseys at 1,000 each, with 150 for delivery. */
      const order = async (channel: any, at: string, quantity: number, more: any = {}) => {
        const [created] = await container.resolve(Modules.ORDER).createOrders([
          {
            currency_code: "npr",
            sales_channel_id: channel?.id,
            items: [{ title: "Jersey", quantity, unit_price: 1000 }],
            shipping_methods: [{ name: "Home", amount: 150 }],
            ...more,
          },
        ])
        await container
          .resolve(ContainerRegistrationKeys.PG_CONNECTION)("order")
          .where({ id: created.id })
          .update({ created_at: new Date(at) })
        return created
      }
      const sell = async (quantity: number) =>
        (
          await api.post(
            "/admin/in-store-sales",
            {
              id: randomUUID(),
              shop_id: shop.id,
              items: [{ variant_id: variant, quantity }],
              payments: [{ method: "cash", amount: 1500 * quantity }],
            },
            owner
          )
        ).data.sale
      const details = async (id: string) =>
        (
          await api.get(
            `/admin/orders/${id}?fields=*items,*payment_collections.payments`,
            owner
          )
        ).data.order

      beforeEach(async () => {
        container = getContainer()
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const [profile] = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles([{ name: "Default", type: "default" }])
        await syncStoreTopology(container)
        const { data: channels } = await query.graph({
          entity: "sales_channel",
          fields: ["id", "name"],
        })
        web = channels.find((c: any) => c.name === "Jersey Pasal Nepal Web")
        own = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Pokhara Store" })
        const { data: locations } = await query.graph({
          entity: "stock_location",
          fields: ["id", "name"],
        })
        shop = locations.find((l: any) => l.name.startsWith("Pokhara"))
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.SALES_CHANNEL]: { sales_channel_id: own.id },
          [Modules.STOCK_LOCATION]: { stock_location_id: shop.id },
        })
        const { result } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Home jersey",
                status: "published",
                shipping_profile_id: profile.id,
                sales_channels: [{ id: web.id }],
                options: [{ title: "Size", values: ["M"] }],
                variants: [
                  {
                    title: "M",
                    options: { Size: "M" },
                    manage_inventory: false,
                    prices: [{ currency_code: "npr", amount: 1500 }],
                  },
                ],
              },
            ],
          } as any,
        })
        variant = result[0].variants[0].id

        const [o, l, n] = await container
          .resolve(Modules.USER)
          .createUsers([
            { email: "owner@jpn.test" },
            { email: "pokhara@jpn.test" },
            { email: "new@jpn.test" },
          ])
        await setStaffAccess(container, [
          { email: o.email, full_access: true, sales_channel_ids: [] },
          { email: l.email, full_access: false, sales_channel_ids: [own.id] },
        ])
        ;[owner, limited, nobody] = [o, l, n].map(as)
      })

      it("counts by day, week and month in Nepal, per channel", async () => {
        // Midnight in Nepal is 18:15 UTC. 13 September 2026 is a Sunday.
        await order(web, "2026-09-12T18:14:59Z", 1)
        await order(web, "2026-09-12T18:15:00Z", 2)
        await order(own, "2026-09-19T18:14:59Z", 3)
        await order(own, "2026-09-19T18:15:00Z", 4)
        await order(web, "2026-08-31T18:14:59Z", 5)
        await order(web, "2026-08-31T18:15:00Z", 6)
        await order(web, "2026-09-13T05:00:00Z", 9, { status: "canceled" })
        await order(web, "2026-09-13T05:00:00Z", 9, { is_draft_order: true, status: "draft" })

        const day = await report("period=day&date=2026-09-13")
        expect(day.channels.map((c: any) => c.name)).toEqual([web.name, own.name])
        expect(day.periods).toHaveLength(14)
        const [before, sunday] = day.periods.slice(-2)
        expect([before.from, before.total.products]).toEqual(["2026-09-12", 1])
        expect(sunday).toMatchObject({
          from: "2026-09-13",
          to: "2026-09-13",
          total: { orders: 1, products: 2, amount: 2150, delivery: 150, unpaid: 2150 },
          channels: [
            { channel_id: web.id, orders: 1, products: 2, amount: 2150 },
            { channel_id: own.id, orders: 0, products: 0, amount: 0 },
          ],
          canceled: 1,
        })

        const week = await report("period=week&date=2026-09-17")
        expect(week.periods.at(-1)).toMatchObject({
          from: "2026-09-13",
          to: "2026-09-19",
          total: { orders: 2, products: 5, amount: 5300 },
          channels: [{ products: 2 }, { products: 3 }],
        })
        expect(week.periods.at(-2).total.products).toBe(1)

        const month = await report("period=month&date=2026-09-30")
        expect(month.periods.at(-1)).toMatchObject({
          from: "2026-09-01",
          to: "2026-09-30",
          total: { orders: 5, products: 16, amount: 16_750 },
          channels: [{ products: 9 }, { products: 7 }],
        })
        expect(month.periods.at(-2).total).toMatchObject({ orders: 1, products: 5 })
      })

      it("agrees with in-store sales, and leaves out undone ones", async () => {
        const today = dayInNepal(new Date())
        await sell(2)
        const undone = await sell(3)
        await api.post(`/admin/in-store-sales/${undone.order_id}/undo`, {}, owner)
        await order(own, new Date().toISOString(), 1)

        const { data: sales } = await api.get(
          `/admin/in-store-sales?shop_id=${shop.id}&date=${today}`,
          owner
        )
        const { total, channels, canceled } = await chosen("period=day")
        expect(channels[1].in_store).toEqual({
          orders: 1,
          products: 2,
          amount: sales.total,
          delivery: 0,
          unpaid: 0,
        })
        expect(total).toEqual({
          orders: 2,
          products: 3,
          amount: 4150,
          delivery: 150,
          unpaid: 1150,
        })
        expect(canceled).toBe(1)
      })

      it("takes a refund and a return off once", async () => {
        // Money back without the goods.
        const goodwill = await details((await sell(1)).order_id)
        await api.post(
          `/admin/payments/${goodwill.payment_collections[0].payments[0].id}/refund`,
          { amount: 500 },
          owner
        )
        expect((await chosen("period=day")).total).toMatchObject({
          orders: 1,
          products: 1,
          amount: 1000,
          unpaid: 0,
        })

        // Goods back first, then the money.
        const back = await details((await sell(2)).order_id)
        const {
          data: { return: started },
        } = await api.post(
          "/admin/returns",
          { order_id: back.id, location_id: shop.id },
          owner
        )
        const step = (path: string, body: any = {}) =>
          api.post(`/admin/returns/${started.id}/${path}`, body, owner)
        const items = [{ id: back.items[0].id, quantity: 1 }]
        await step("request-items", { items })
        await step("request")
        await step("receive")
        await step("receive-items", { items })
        await step("receive/confirm")
        const returned = { orders: 2, products: 2, amount: 2500, unpaid: 0 }
        expect((await chosen("period=day")).total).toMatchObject(returned)
        await api.post(
          `/admin/payments/${back.payment_collections[0].payments[0].id}/refund`,
          { amount: 1500 },
          owner
        )
        expect((await chosen("period=day")).total).toMatchObject(returned)
      })

      it("shows limited staff only their own channel", async () => {
        const at = "2026-09-13T05:00:00Z"
        await order(web, at, 5)
        await order(web, at, 1, { status: "canceled" })
        await order(null, at, 7)
        await order(own, at, 2)

        const theirs = await report("period=day&date=2026-09-13", limited)
        expect(theirs.channels).toEqual([{ id: own.id, name: own.name }])
        expect(theirs.periods.at(-1)).toMatchObject({
          total: { orders: 1, products: 2, amount: 2150 },
          canceled: 0,
        })
        expect(JSON.stringify(theirs)).not.toContain(web.id)

        const none = await report("period=day&date=2026-09-13", nobody)
        expect(none.channels).toEqual([])
        expect(none.periods.at(-1).total.orders).toBe(0)

        const all = await report("period=day&date=2026-09-13")
        expect(all.channels.map((c: any) => c.name)).toEqual([
          web.name,
          own.name,
          "No channel",
        ])
        expect(all.periods.at(-1).total.products).toBe(14)
      })

      it("refuses other periods and dates", async () => {
        for (const query of ["period=year", "date=2026-02-30", "date=x"]) {
          const { status } = await api.get(`/admin/sales-report?${query}`, {
            ...owner,
            validateStatus: () => true,
          })
          expect(status).toBe(400)
        }
        expect(
          (await api.get("/admin/sales-report", { validateStatus: () => true })).status
        ).toBe(401)
      })
    })
  },
})
