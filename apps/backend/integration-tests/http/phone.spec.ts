import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import {
  completeCartWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { syncStoreTopology } from "../../src/lib/channels/sync"

jest.setTimeout(180_000)

const PHONE = "+977 980-0000000"
const ADDRESS = {
  first_name: "Sita",
  last_name: "Rai",
  address_1: "Lakeside 6",
  city: "Pokhara",
  country_code: "np",
}
const NEEDS_PHONE = "Please add a valid phone number to place your order."
const INVALID = "Please enter a valid phone number."

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("phone numbers", () => {
      let container: any, headers: any, regionId: string, variantId: string
      let channelId: string

      /** The response, also when it is a refusal. */
      const post = (path: string, body: object = {}, extra = {}) =>
        api
          .post(path, body, { headers: { ...headers, ...extra } })
          .catch((e: any) => e.response ?? Promise.reject(e))
      const answer = ({ status, data }: any) => [status, data.message]

      const setPhone = (cartId: string, phone?: string) =>
        post(`/store/carts/${cartId}`, {
          email: "sita@example.com",
          shipping_address: { ...ADDRESS, phone },
        })
      /** A cart with the given delivery, ready for its payment. */
      const newCart = async (phone?: string, code = "inside-valley") => {
        const { data } = await post("/store/carts", {
          region_id: regionId,
          items: [{ variant_id: variantId, quantity: 1 }],
        })
        const id = data.cart.id
        await setPhone(id, phone)
        const { data: options } = await api.get(
          `/store/shipping-options?cart_id=${id}`,
          { headers }
        )
        await post(`/store/carts/${id}/shipping-methods`, {
          option_id: options.shipping_options.find(
            (o: any) => o.type.code === code
          ).id,
        })
        const { data: payment } = await post("/store/payment-collections", {
          cart_id: id,
        })
        return { id, collectionId: payment.payment_collection.id }
      }
      const pay = (collectionId: string) =>
        post(`/store/payment-collections/${collectionId}/payment-sessions`, {
          provider_id: "pp_system_default",
        })
      const complete = (id: string) => post(`/store/carts/${id}/complete`)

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
        channelId = channels.find((c: any) => c.stock_locations?.length).id
        const { data: keys } = await query.graph({
          entity: "api_key",
          fields: ["token", "type", "sales_channels.id"],
        })
        headers = {
          "x-publishable-api-key": keys.find(
            (k: any) =>
              k.type === "publishable" &&
              k.sales_channels.some((c: any) => c.id === channelId)
          ).token,
        }
        const { data: regions } = await query.graph({
          entity: "region",
          fields: ["id"],
        })
        regionId = regions[0].id

        const { result: products } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Home jersey",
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
        variantId = products[0].variants[0].id
      })

      it.each(["inside-valley", "pickup-pokhara"])(
        "are needed before the payment and the order: %s",
        async (code) => {
          for (const phone of [undefined, "12345"]) {
            const { id, collectionId } = await newCart(phone, code)
            expect(answer(await pay(collectionId))).toEqual([400, NEEDS_PHONE])
            expect(answer(await complete(id))).toEqual([400, NEEDS_PHONE])
          }

          const { id, collectionId } = await newCart(PHONE, code)
          expect((await pay(collectionId)).status).toBe(200)
          await setPhone(id, "")
          expect(answer(await complete(id))).toEqual([400, NEEDS_PHONE])
          await setPhone(id, PHONE)
          const { data } = await complete(id)
          expect(data.type).toBe("order")
          // Asking again returns the same order.
          expect((await complete(id)).data.order.id).toBe(data.order.id)
        }
      )

      it("do not hold up an order that is paid already", async () => {
        const { id, collectionId } = await newCart(PHONE)
        await pay(collectionId)
        await setPhone(id, "")
        // As the eSewa job does.
        const { result } = await completeCartWorkflow(container).run({
          input: { id },
        })
        expect(result.id).toMatch(/^order_/)
      })

      it("are optional on orders that staff create", async () => {
        const secret = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
          .projectConfig.http.jwtSecret
        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "owner@jpn.test" })
        const admin = {
          authorization: `Bearer ${generateJwtToken(
            {
              actor_id: user.id,
              actor_type: "user",
              auth_identity_id: "auth_owner",
              app_metadata: { user_id: user.id },
            },
            { secret, expiresIn: "1h" }
          )}`,
        }
        const { status, data } = await post(
          "/admin/draft-orders",
          {
            email: "walk-in@example.com",
            region_id: regionId,
            sales_channel_id: channelId,
            shipping_address: ADDRESS,
            items: [{ variant_id: variantId, quantity: 1 }],
          },
          admin
        )
        expect(status).toBe(200)
        const converted = await post(
          `/admin/draft-orders/${data.draft_order.id}/convert-to-order`,
          {},
          admin
        )
        expect(converted.status).toBe(200)
      })

      it("are optional to sign up, but valid once saved", async () => {
        const register = async (email: string) =>
          (
            await post("/auth/customer/emailpass/register", {
              email,
              password: "secret-1",
            })
          ).data.token
        const as = (token: string) => ({ authorization: `Bearer ${token}` })
        const signUp = async (email: string, phone?: string) =>
          post("/store/customers", { email, phone }, as(await register(email)))

        expect(answer(await signUp("a@example.com", "12"))).toEqual([400, INVALID])
        expect((await signUp("b@example.com", "")).status).toBe(200)
        expect((await signUp("c@example.com")).status).toBe(200)

        const { data } = await post("/auth/customer/emailpass", {
          email: "c@example.com",
          password: "secret-1",
        })
        const me = as(data.token)
        const path = "/store/customers/me"
        for (const phone of ["", "12345", null]) {
          expect(answer(await post(path, { phone }, me))).toEqual([400, INVALID])
          expect(
            answer(await post(`${path}/addresses`, { ...ADDRESS, phone }, me))
          ).toEqual([400, INVALID])
        }
        expect((await post(path, { first_name: "Sita" }, me)).status).toBe(200)
        const saved = await post(path, { phone: PHONE }, me)
        expect(saved.data.customer.phone).toBe(PHONE)

        // An imported address may have no number. It can still be the default.
        const [address] = await container
          .resolve(Modules.CUSTOMER)
          .createCustomerAddresses([
            { ...ADDRESS, customer_id: saved.data.customer.id },
          ])
        const one = `${path}/addresses/${address.id}`
        expect(
          (await post(one, { is_default_shipping: true }, me)).status
        ).toBe(200)
        expect(answer(await post(one, { phone: "1" }, me))).toEqual([400, INVALID])
        expect((await post(one, { phone: PHONE }, me)).status).toBe(200)
      })
    })
  },
})
