import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { sendOrderEmail } from "../../src/lib/order-email/send"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("order email", () => {
      let container: any, headers: any, regionId: string, variantId: string

      const order = async (code: string) => {
        const post = async (path: string, body: object = {}) =>
          (await api.post(path, body, { headers })).data
        const { cart } = await post("/store/carts", {
          region_id: regionId,
          email: "sita@example.com",
          items: [{ variant_id: variantId, quantity: 2 }],
          shipping_address: {
            first_name: "Sita",
            last_name: "<Rai>",
            address_1: "Lakeside 6",
            city: "Pokhara",
            country_code: "np",
            phone: "+977 980-0000000",
          },
        })
        const { data } = await api.get(`/store/shipping-options?cart_id=${cart.id}`, { headers })
        await post(`/store/carts/${cart.id}/shipping-methods`, {
          option_id: data.shipping_options.find((o: any) => o.type.code === code).id,
        })
        const { payment_collection } = await post("/store/payment-collections", { cart_id: cart.id })
        await post(`/store/payment-collections/${payment_collection.id}/payment-sessions`, {
          provider_id: "pp_system_default",
        })
        return (await post(`/store/carts/${cart.id}/complete`)).order
      }
      const emails = async (id: string) =>
        container.resolve(Modules.NOTIFICATION).listNotifications({ resource_id: id })
      const arrives = async (id: string) => {
        for (let i = 0; i < 50 && !(await emails(id)).some((e: any) => e.status === "success"); i++) {
          await new Promise((done) => setTimeout(done, 100))
        }
        return emails(id)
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
          fields: ["id", "stock_locations.id"],
        })
        const channelId = channels.find((c: any) => c.stock_locations?.length).id
        const { data: keys } = await query.graph({
          entity: "api_key",
          fields: ["token", "type", "sales_channels.id"],
        })
        headers = {
          "x-publishable-api-key": keys.find((k: any) =>
            k.sales_channels.some((c: any) => c.id === channelId)
          ).token,
        }
        regionId = (await query.graph({ entity: "region", fields: ["id"] })).data[0].id
        const { result } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Home <jersey>",
                status: "published",
                shipping_profile_id: profile.id,
                options: [{ title: "Size", values: ["M"] }],
                sales_channels: [{ id: channelId }],
                variants: [
                  {
                    title: "M",
                    manage_inventory: false,
                    options: { Size: "M" },
                    prices: [{ currency_code: "npr", amount: 1500 }],
                  },
                ],
              },
            ],
          },
        })
        variantId = result[0].variants[0].id
      })

      it("goes to the customer once, with what they ordered", async () => {
        const send = jest.spyOn(container.resolve(ContainerRegistrationKeys.LOGGER), "info")
        const placed = await order("inside-valley")
        const [email, ...more] = await arrives(placed.id)
        expect(more).toEqual([])
        expect(email).toMatchObject({ to: "sita@example.com", channel: "email", status: "success" })

        const text = send.mock.calls.map(([m]) => String(m)).find((m) => m.startsWith("Email to"))!
        expect(text).toContain(`Order ${placed.display_id} received`)
        expect(text).toContain("2 x Home <jersey>, Size M: Rs. 3,000")
        expect(text).toContain("Delivery: Rs. 150")
        expect(text).toContain("Total: Rs. 3,150")
        expect(text).toContain("You pay in cash on delivery.")
        expect(text).toContain("Lakeside 6")
        expect(text).toContain(`/order/${placed.id}/confirmed`)

        // The same event again sends nothing.
        await sendOrderEmail(container, placed.id)
        expect(await emails(placed.id)).toHaveLength(1)
        send.mockRestore()
      })

      it("tells who collects the order to pay at the shop", async () => {
        const send = jest.spyOn(container.resolve(ContainerRegistrationKeys.LOGGER), "info")
        const placed = await order("pickup-pokhara")
        await arrives(placed.id)
        const text = send.mock.calls.map(([m]) => String(m)).find((m) => m.startsWith("Email to"))!
        expect(text).toContain("Pickup: Free")
        expect(text).toContain("You pay when you collect it at the shop.")
        expect(text).not.toContain("Lakeside 6")
        send.mockRestore()
      })
    })
  },
})
