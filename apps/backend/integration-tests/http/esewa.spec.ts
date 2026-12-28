import { createServer, Server } from "http"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import reconcile from "../../src/jobs/reconcile-esewa-payments"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { ESEWA_PAYMENTS_MODULE } from "../../src/modules/esewa-payments"
import { STAFF_ACCESS_MODULE } from "../../src/modules/staff-access"

jest.setTimeout(180_000)

const ESEWA = "pp_esewa_esewa"
const CASH = "pp_system_default"

/** Stands in for eSewa's status API: transaction id to its status. */
const esewa = { statuses: {} as Record<string, string>, down: false }
const server: Server = createServer((req, res) => {
  const query = new URL(req.url!, "http://localhost").searchParams
  const id = query.get("transaction_uuid")!
  const status = esewa.statuses[id] ?? "NOT_FOUND"
  res.setHeader("content-type", "application/json")
  res.statusCode = esewa.down ? 503 : 200
  res.end(
    JSON.stringify(
      esewa.down
        ? { code: 0, error_message: "Service is currently unavailable" }
        : {
            product_code: query.get("product_code"),
            transaction_uuid: id,
            total_amount: Number(query.get("total_amount")),
            status,
            ref_id: status === "COMPLETE" ? `REF${id.slice(-4)}` : null,
          }
    )
  )
})
server.listen(39_217, "127.0.0.1")
afterAll(() => {
  server.close()
})

medusaIntegrationTestRunner({
  env: {
    JWT_SECRET: "test",
    COOKIE_SECRET: "test",
    ESEWA_STATUS_URL: "http://127.0.0.1:39217/status/",
    STOREFRONT_URL: "https://shop.example.test",
  },
  testSuite: ({ api, getContainer }) => {
    describe("eSewa payments", () => {
      let container: any, headers: any, admin: any
      let regionId: string, variantId: string

      const send = (path: string, body: object = {}, config = headers) =>
        api
          .post(path, body, { headers: config })
          .catch((e: any) => e.response ?? Promise.reject(e))

      /** A cart with delivery (150), ready for its payment. */
      const newCart = async (quantity = 1) => {
        const { data } = await send("/store/carts", {
          region_id: regionId,
          items: [{ variant_id: variantId, quantity }],
          metadata: { channel: "main" },
        })
        const id = data.cart.id
        await send(`/store/carts/${id}`, {
          email: "sita@example.com",
          shipping_address: {
            first_name: "Sita",
            last_name: "Rai",
            phone: "+977 980-0000000",
            address_1: "Lakeside 6",
            city: "Pokhara",
            country_code: "np",
          },
        })
        const { data: options } = await api.get(
          `/store/shipping-options?cart_id=${id}`,
          { headers }
        )
        await send(`/store/carts/${id}/shipping-methods`, {
          option_id: options.shipping_options.find(
            (o: any) => o.type.code === "inside-valley"
          ).id,
        })
        const { data: payment } = await send("/store/payment-collections", {
          cart_id: id,
        })
        return {
          id,
          itemId: data.cart.items[0].id,
          collectionId: payment.payment_collection.id,
        }
      }
      type Cart = Awaited<ReturnType<typeof newCart>>

      /** Starts a payment and returns the session's data. */
      const start = async (
        cart: Cart,
        provider_id = ESEWA,
        data?: object
      ): Promise<any> => {
        const response = await send(
          `/store/payment-collections/${cart.collectionId}/payment-sessions`,
          { provider_id, data }
        )
        expect(response.status).toBe(200)
        return response.data.payment_collection.payment_sessions[0].data
      }
      const settle = async (cart: Cart) =>
        (await send(`/store/carts/${cart.id}/esewa`)).data.status
      const complete = async (cart: Cart) =>
        (await send(`/store/carts/${cart.id}/complete`)).data

      const ledger = () => container.resolve(ESEWA_PAYMENTS_MODULE)
      const record = async (id: string) =>
        (await ledger().listEsewaTransactions({ id }))[0]
      /** As if some time went by since the last check. */
      const runJob = async () => {
        const all = await ledger().listEsewaTransactions({
          next_check_at: { $ne: null },
        })
        await ledger().updateEsewaTransactions(
          all.map(({ id }: any) => ({ id, next_check_at: new Date(0) }))
        )
        await reconcile(container)
      }
      const orders = async () =>
        (
          await container.resolve(ContainerRegistrationKeys.QUERY).graph({
            entity: "order",
            fields: [
              "id",
              "total",
              "payment_collections.status",
              "payment_collections.payments.id",
              "payment_collections.payments.provider_id",
              "payment_collections.payments.data",
            ],
          })
        ).data
      const notices = async () =>
        (
          await container
            .resolve(Modules.NOTIFICATION)
            .listNotifications({ channel: "feed" })
        ).map((n: any) => n.data.title)
      const until = async (check: () => Promise<unknown>) => {
        for (let i = 0; i < 50 && !(await check()); i++) {
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        expect(await check()).toBeTruthy()
      }

      beforeEach(async () => {
        esewa.statuses = {}
        esewa.down = false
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

        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "owner@example.com" })
        await container.resolve(STAFF_ACCESS_MODULE).createStaffAccesses({
          email: "owner@example.com",
          full_access: true,
          sales_channel_ids: [],
        })
        admin = {
          authorization: `Bearer ${generateJwtToken(
            {
              actor_id: user.id,
              actor_type: "user",
              auth_identity_id: "auth_owner",
            },
            { secret: "test", expiresIn: "1d" }
          )}`,
        }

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

      it("places a paid order once, however often the customer returns", async () => {
        const cart = await newCart()
        const session = await start(cart)
        expect(session.form_fields).toMatchObject({
          total_amount: "1650",
          success_url: `https://shop.example.test/api/esewa/success/${cart.id}/main`,
        })
        // Not paid yet: a return changes nothing.
        expect(await settle(cart)).toBe("none")
        expect((await complete(cart)).type).not.toBe("order")
        expect(await orders()).toHaveLength(0)

        const { transaction_uuid: id } = await start(cart)
        esewa.statuses[id] = "COMPLETE"
        const answers = await Promise.all([settle(cart), settle(cart)])
        expect(answers).toEqual(["ordered", "ordered"])
        const { type, order } = await complete(cart)
        expect(type).toBe("order")
        await runJob()

        const [placed, ...others] = await orders()
        expect(others).toHaveLength(0)
        expect(placed).toMatchObject({
          id: order.id,
          payment_collections: [{ status: "completed" }],
        })
        expect(placed.payment_collections[0].payments[0].data).toMatchObject({
          paid_transaction_uuid: id,
          esewa_ref_id: `REF${id.slice(-4)}`,
        })
        expect(await record(id)).toMatchObject({
          order_id: order.id,
          problem: null,
          next_check_at: null,
        })
        expect(await notices()).toEqual([])
      })

      it("places the order when the client completes the cart itself", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        esewa.statuses[id] = "COMPLETE"
        const { type, order } = await complete(cart)
        expect(type).toBe("order")
        await until(async () => (await record(id)).order_id === order.id)
      })

      it("never lets one payment pay for a second order", async () => {
        const first = await newCart()
        const paid = await start(first)
        esewa.statuses[paid.transaction_uuid] = "COMPLETE"
        expect((await complete(first)).type).toBe("order")

        const second = await newCart()
        const claim = { transaction_uuid: paid.transaction_uuid, total_amount: "1650" }
        const session = await start(second, ESEWA, {
          ...claim,
          cart_id: first.id,
          previous_transactions: [claim],
        })
        expect(session.cart_id).toBe(second.id)
        expect(session.transaction_uuid).not.toBe(paid.transaction_uuid)
        expect(await settle(second)).toBe("none")
        expect((await complete(second)).type).not.toBe("order")
        expect(await orders()).toHaveLength(1)
      })

      it("places the order of a customer who paid and never came back", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        // Looked at another method afterwards, which drops eSewa's session.
        await start(cart, CASH)
        esewa.statuses[id] = "COMPLETE"
        await runJob()

        const [order] = await orders()
        expect(order.payment_collections[0].status).toBe("completed")
        expect(order.payment_collections[0].payments[0]).toMatchObject({
          provider_id: ESEWA,
          data: { paid_transaction_uuid: id },
        })
      })

      it("reports a payment that is lower than the bag, and allows a new one after it is handled", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        await send(`/store/carts/${cart.id}/line-items/${cart.itemId}`, {
          quantity: 2,
        })
        esewa.statuses[id] = "COMPLETE"
        expect(await settle(cart)).toBe("short")
        expect(await settle(cart)).toBe("short")
        expect(await orders()).toHaveLength(0)
        expect(await record(id)).toMatchObject({ problem: "short" })
        expect(await notices()).toEqual(["Paid too little on eSewa"])

        expect((await send(`/admin/esewa/${id}/resolve`, {}, admin)).status).toBe(200)
        expect(await record(id)).toMatchObject({ resolved_by: "owner@example.com" })
        expect(await settle(cart)).toBe("none")
        const { transaction_uuid: next } = await start(cart)
        esewa.statuses[next] = "COMPLETE"
        expect(await settle(cart)).toBe("ordered")
      })

      it("accepts a higher payment and reports the rest", async () => {
        const cart = await newCart(2)
        const { transaction_uuid: id } = await start(cart)
        await send(`/store/carts/${cart.id}/line-items/${cart.itemId}`, {
          quantity: 1,
        })
        esewa.statuses[id] = "COMPLETE"
        expect(await settle(cart)).toBe("ordered")
        expect(Number((await orders())[0].total)).toBe(1650)
        const { problem, problem_detail } = await record(id)
        expect(problem).toBe("over")
        expect(problem_detail).toContain("NPR 1,500 back")
      })

      it("reports a payment for an order that was paid another way", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        await start(cart, CASH)
        const { order } = await complete(cart)
        // Paid in a tab that was still open.
        esewa.statuses[id] = "COMPLETE"
        await runJob()
        expect(await record(id)).toMatchObject({
          problem: "extra",
          order_id: order.id,
        })
        const { data } = await api.get("/admin/esewa", { headers: admin })
        expect(data).toMatchObject({
          count: 1,
          attention: 1,
          payments: [{ id, customer: "Sita Rai", order_number: 1 }],
        })

        // Sent back in eSewa's portal.
        esewa.statuses[id] = "FULL_REFUND"
        await runJob()
        expect(await record(id)).toMatchObject({
          problem: "extra",
          resolved_by: "eSewa",
          next_check_at: null,
        })
      })

      it("reports a paid cart that can't be ordered, and orders it once it can", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        esewa.statuses[id] = "COMPLETE"
        const stock = (manage_inventory: boolean) =>
          updateProductVariantsWorkflow(container).run({
            input: {
              product_variants: [{ id: variantId, manage_inventory }],
            } as any,
          })
        await stock(true)
        expect(await settle(cart)).toBe("failed")
        expect(await record(id)).toMatchObject({ problem: "no_order" })
        await runJob()
        expect(await notices()).toEqual(["Paid on eSewa, but there is no order"])

        await stock(false)
        await runJob()
        expect(await orders()).toHaveLength(1)
        expect(await record(id)).toMatchObject({ problem: null })
      })

      it("does not guess when eSewa gives no answer", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        esewa.statuses[id] = "COMPLETE"
        esewa.down = true
        expect(await settle(cart)).toBe("unknown")
        expect((await complete(cart)).type).not.toBe("order")
        const { data } = await api.get("/admin/esewa/connection", { headers: admin })
        expect(data).toMatchObject({ ok: false, environment: "test" })

        esewa.down = false
        await runJob()
        expect(await orders()).toHaveLength(1)
      })

      it("lists refunds until they are made in eSewa's portal", async () => {
        const cart = await newCart()
        const { transaction_uuid: id } = await start(cart)
        esewa.statuses[id] = "COMPLETE"
        const { order } = await complete(cart)
        await until(async () => (await record(id)).order_id)

        const [{ payment_collections }] = await orders()
        const paymentId = payment_collections[0].payments[0].id
        const refund = (amount: number) =>
          send(`/admin/payments/${paymentId}/refund`, { amount }, admin)
        expect((await refund(500)).status).toBe(200)
        expect((await refund(150)).status).toBe(200)
        expect(await record(id)).toMatchObject({
          problem: "refund",
          refund_due: "650",
        })
        await runJob()
        const { data } = await api.get(`/admin/orders/${order.id}/esewa`, {
          headers: admin,
        })
        expect(data.payments).toMatchObject([{ id, problem: "refund" }])

        await send(`/admin/esewa/${id}/resolve`, {}, admin)
        await refund(100)
        expect(await record(id)).toMatchObject({
          refund_due: "100",
          resolved_at: null,
        })
      })
    })
  },
})
