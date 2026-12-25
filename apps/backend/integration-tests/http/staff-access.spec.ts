import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import {
  resolveStaffScope,
  setStaffAccess,
} from "../../src/lib/staff-access/access"
import {
  installedTypeGraph,
  isPrivateType,
} from "../../src/lib/staff-access/type-graph"

jest.setTimeout(120_000)

medusaIntegrationTestRunner({
  env: { JWT_SECRET: "test", COOKIE_SECRET: "test" },
  testSuite: ({ api, getContainer }) => {
    describe("staff limited to Pokhara", () => {
      let container: any
      let main: any, pokhara: any
      let theirs: any, other: any
      let owner: any, limited: any, nobody: any
      let ownerId: string

      const as = (userId: string, email: string) => ({
        headers: {
          authorization: `Bearer ${generateJwtToken(
            {
              actor_id: userId,
              actor_type: "user",
              auth_identity_id: `auth_${email}`,
              app_metadata: { user_id: userId },
            },
            {
              secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
                .projectConfig.http.jwtSecret,
              expiresIn: "1h",
            }
          )}`,
        },
      })
      const status = (promise: Promise<any>) =>
        promise.then(
          (r) => r.status,
          (e) => e.response?.status ?? Promise.reject(e)
        )

      /** An order with a payment, a fulfillment, a return and a reservation. */
      const createOrder = async (channel: any, customer: any) => {
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        const order = await container.resolve(Modules.ORDER).createOrders({
          sales_channel_id: channel.id,
          customer_id: customer.id,
          email: `buyer@${channel.name.toLowerCase()}.test`,
          currency_code: "npr",
          items: [{ title: "Home jersey", quantity: 1, unit_price: 1000 }],
        })
        const payments = container.resolve(Modules.PAYMENT)
        const collection = await payments.createPaymentCollections({
          currency_code: "npr",
          amount: 1000,
        })
        const session = await payments.createPaymentSession(collection.id, {
          provider_id: "pp_system_default",
          currency_code: "npr",
          amount: 1000,
          data: {},
        })
        const payment = await payments.authorizePaymentSession(session.id, {})
        await link.create({
          [Modules.ORDER]: { order_id: order.id },
          [Modules.PAYMENT]: { payment_collection_id: collection.id },
        })
        const ret = await container.resolve(Modules.ORDER).createReturns({
          order_id: order.id,
          items: [],
        })
        return { order, collection, payment, ret }
      }

      beforeEach(async () => {
        container = getContainer()
        const users = container.resolve(Modules.USER)
        const channels = container.resolve(Modules.SALES_CHANNEL)
        const customers = container.resolve(Modules.CUSTOMER)

        ;[main, pokhara] = await channels.createSalesChannels([
          { name: "Main" },
          { name: "Pokhara" },
        ])
        const [o, l, n] = await users.createUsers([
          { email: "owner@jpn.test" },
          { email: "Pokhara@jpn.test" },
          { email: "new@jpn.test" },
        ])
        ownerId = o.id
        owner = as(o.id, o.email)
        limited = as(l.id, l.email)
        nobody = as(n.id, n.email)
        await setStaffAccess(container, [
          { email: o.email, full_access: true, sales_channel_ids: [] },
          {
            email: l.email,
            full_access: false,
            sales_channel_ids: [pokhara.id],
          },
        ])

        // The same customer buys in both channels.
        const customer = await customers.createCustomers({
          email: "buyer@jpn.test",
        })
        theirs = await createOrder(pokhara, customer)
        other = await createOrder(main, customer)
      })

      it("lists only their orders, whatever filter is sent", async () => {
        const ids = async (query: string, who = limited) =>
          (await api.get(`/admin/orders${query}`, who)).data.orders.map(
            (o: any) => o.id
          )
        expect((await ids("", owner)).sort()).toEqual(
          [theirs.order.id, other.order.id].sort()
        )
        expect(await ids("")).toEqual([theirs.order.id])
        expect(await ids(`?sales_channel_id[]=${main.id}`)).toEqual([])
        expect(
          await ids(
            `?sales_channel_id[]=${main.id}&sales_channel_id[]=${pokhara.id}`
          )
        ).toEqual([theirs.order.id])
        expect(await ids(`?id=${other.order.id}`)).toEqual([])
        expect(await ids(`?customer_id=${other.order.customer_id}`)).toEqual([
          theirs.order.id,
        ])
        expect(await ids("", nobody)).toEqual([])
      })

      it("opens only their orders by id", async () => {
        const get = (path: string) => status(api.get(path, limited))
        expect(await get(`/admin/orders/${theirs.order.id}`)).toBe(200)
        for (const path of [
          `/admin/orders/${other.order.id}`,
          `/admin/orders/${other.order.id}/`,
          `/admin/orders/${other.order.id}/preview`,
          `/admin/orders/${other.order.id}/changes`,
          `/admin/orders/${other.order.id}/line-items`,
          `/admin/payments/${other.payment.id}`,
          `/admin/returns/${other.ret.id}`,
          `/admin/draft-orders/${other.order.id}`,
        ]) {
          expect([path, await get(path)]).toEqual([path, 404])
        }
        expect(await get(`/admin/payments/${theirs.payment.id}`)).toBe(200)
        expect(await get(`/admin/returns/${theirs.ret.id}`)).toBe(200)
        expect(await get("/admin/payments")).toBe(403)
        expect(await get("/admin/returns")).toBe(403)
        expect(await get(`/admin/returns?order_id=${other.order.id}`)).toBe(404)
        const { data } = await api.get(
          `/admin/returns?order_id=${theirs.order.id}`,
          limited
        )
        expect(data.returns.map((r: any) => r.id)).toEqual([theirs.ret.id])
      })

      it("changes only their orders", async () => {
        const post = (path: string, body = {}) =>
          status(api.post(path, body, limited))
        expect(
          await post(`/admin/orders/${other.order.id}`, { email: "x@x.test" })
        ).toBe(404)
        expect(await post(`/admin/orders/${other.order.id}/cancel`)).toBe(404)
        expect(await post(`/admin/payments/${other.payment.id}/capture`)).toBe(404)
        expect(
          await post(
            `/admin/payment-collections/${theirs.collection.id}/mark-as-paid`,
            { order_id: other.order.id }
          )
        ).toBe(404)
        for (const kind of ["returns", "exchanges", "order-edits"]) {
          expect(
            await post(`/admin/${kind}`, { order_id: other.order.id })
          ).toBe(404)
        }
        expect(await post("/admin/draft-orders", {})).toBe(403)
        expect(
          await post("/admin/draft-orders", { sales_channel_id: main.id })
        ).toBe(403)

        expect(
          await post(`/admin/orders/${theirs.order.id}`, { email: "x@x.test" })
        ).toBe(200)
        expect(await post(`/admin/payments/${theirs.payment.id}/capture`)).toBe(200)
        expect(
          await post("/admin/order-edits", { order_id: theirs.order.id })
        ).toBe(200)
      })

      it("does not reach other orders through related data", async () => {
        const customer = theirs.order.customer_id
        const responses = await Promise.all(
          [
            `/admin/orders/${theirs.order.id}?fields=*customer,*customer.orders,customer.orders.id,sales_channel.orders.id`,
            `/admin/customers/${customer}?fields=email,orders,*orders,orders.id,orders.email`,
            `/admin/customers?fields=%2Borders.id,*orders`,
            `/admin/sales-channels?fields=id,name,orders.id,*orders`,
            `/admin/payments/${theirs.payment.id}?fields=*payment_collection,payment_collection.payment_providers.payment_collections.id`,
          ].map((path) => api.get(path, limited))
        )
        for (const { data } of responses) {
          expect(JSON.stringify(data)).not.toContain(other.order.id)
          expect(JSON.stringify(data)).not.toContain(other.collection.id)
        }
        // The check means something: the owner does get them this way.
        const { data } = await api.get(
          `/admin/customers/${customer}?fields=email,orders.id`,
          owner
        )
        expect(JSON.stringify(data)).toContain(other.order.id)
      })

      it("searches only their orders", async () => {
        const search = async (query: string, who = limited) =>
          (await api.get(`/admin/search?${query}`, who)).data.results
        const orders = (results: any[]) =>
          results.find((r) => r.entity === "order")?.data.map((o: any) => o.id)
        expect(orders(await search("q=buyer", owner))).toHaveLength(2)
        const all = await search("q=buyer")
        expect(orders(all)).toEqual([theirs.order.id])
        expect(all.map((r: any) => r.entity)).toContain("customer")
        expect(all.map((r: any) => r.entity)).not.toContain("secret_api_key")
        const only = await search("q=buyer&entity[]=order")
        expect(only).toHaveLength(1)
        expect(orders(only)).toEqual([theirs.order.id])
      })

      it("shows products and the rest, without letting them change it", async () => {
        for (const path of [
          "products",
          "product-variants",
          "customers",
          "inventory-items",
          "promotions",
          "price-lists",
          "stock-locations",
          "sales-channels",
          "regions",
          "stores",
          "notifications",
          "reservations",
          "users/me",
        ]) {
          expect([
            path,
            await status(api.get(`/admin/${path}`, limited)),
          ]).toEqual([path, 200])
        }
        expect(
          await status(api.post("/admin/products", { title: "x" }, limited))
        ).toBe(403)
      })

      it("cannot widen their own access", async () => {
        const body = {
          email: "pokhara@jpn.test",
          full_access: true,
          sales_channel_ids: [],
        }
        expect(await status(api.post("/admin/staff-access", body, limited))).toBe(403)
        for (const path of ["staff-access", "invites", "api-keys", "workflows-executions", "saleor-migration/overview"]) {
          expect(await status(api.get(`/admin/${path}`, limited))).toBe(403)
        }
        const me = await api.get("/admin/staff-access/me", limited)
        expect(me.data).toEqual({
          full_access: false,
          channels: [expect.objectContaining({ name: "Pokhara" })],
        })
      })

      it("lets an owner manage access and always keeps one owner", async () => {
        const post = (body: any) =>
          api.post(
            "/admin/staff-access",
            { full_access: false, sales_channel_ids: [], ...body },
            owner
          )
        await post({ email: "NEW@jpn.test", sales_channel_ids: [main.id] })
        const { data } = await api.get("/admin/orders", nobody)
        expect(data.orders.map((o: any) => o.id)).toEqual([other.order.id])

        expect(
          await status(post({ email: "new@jpn.test", sales_channel_ids: ["x"] }))
        ).toBe(400)
        expect(await status(post({ email: "owner@jpn.test" }))).toBe(400)
        expect(
          await status(api.delete(`/admin/users/${ownerId}`, owner))
        ).toBe(400)
      })

      it("accepts an invite only for the invited email", async () => {
        const users = container.resolve(Modules.USER)
        const invite = await users.createInvites({ email: "guest@jpn.test" })
        const registered = await api.post("/auth/user/emailpass/register", {
          email: "guest@jpn.test",
          password: "supersecret",
        })
        const { data } = await api.post(
          `/admin/invites/accept?token=${invite.token}`,
          { email: "owner2@jpn.test", first_name: "G" },
          { headers: { authorization: `Bearer ${registered.data.token}` } }
        )
        expect(data.user.email).toBe("guest@jpn.test")
      })

      it("knows which of Medusa's types hold order data", () => {
        // Fails when an upgrade adds a type: decide if it belongs in
        // PRIVATE_TYPES, then update the snapshot.
        const types = [...installedTypeGraph().keys()]
        expect(types.filter((t) => !isPrivateType(t)).sort()).toMatchSnapshot()
      })
    })

    describe("a store without owners", () => {
      it("makes the first person to sign in the owner, not the second", async () => {
        const container = getContainer()
        const users = container.resolve(Modules.USER)
        const [first, second] = await users.createUsers([
          { email: "first@jpn.test" },
          { email: "second@jpn.test" },
        ])
        expect(await resolveStaffScope(container, first.id)).toEqual({ full: true })
        expect(await resolveStaffScope(container, second.id)).toEqual({
          full: false,
          channelIds: [],
        })
      })
    })
  },
})
