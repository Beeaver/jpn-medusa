import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  createPromotionsWorkflow,
} from "@medusajs/medusa/core-flows"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { setStaffAccess } from "../../src/lib/staff-access/access"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  env: {
    JWT_SECRET: "test",
    COOKIE_SECRET: "test",
    STOREFRONT_URL: "https://shop.test",
  },
  testSuite: ({ api, getContainer }) => {
    describe("team orders", () => {
      let container: any
      let store: any, owner: any, main: any, elsewhere: any
      let home: any, keeper: any, mixed: any, scarf: any
      let regionId: string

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
      /** Status and message of a refused request. */
      const refusal = (promise: Promise<any>) =>
        promise.then(
          (r) => [r.status, "accepted"],
          (e) => [e.response?.status, e.response?.data?.message]
        )
      const size = (product: any, title: string) =>
        product.variants.find((v: any) => v.title === title).id
      const player = (
        product: any,
        variant: string | null,
        name: string,
        number: string,
        quantity = 1
      ) => ({
        product_id: product.id,
        variant_id: variant && size(product, variant),
        name,
        number,
        quantity,
      })

      const newCart = async () =>
        (await api.post("/store/carts", { region_id: regionId }, store)).data.cart
      const getCart = async (id: string) =>
        (await api.get(`/store/carts/${id}`, store)).data.cart
      const addTeam = (body: any) => api.post("/store/team-orders", body, store)
      const admin = async (path: string, body?: any, who = owner) =>
        (body
          ? await api.post(`/admin/team-orders/${path}`, body, who)
          : await api.get(`/admin/team-orders/${path}`, who)
        ).data.team_order

      /** Pays on delivery, as the storefront's checkout does. */
      const checkOut = async (cartId: string) => {
        const address = {
          first_name: "Asha",
          last_name: "Rai",
          address_1: "Newroad",
          city: "Kathmandu",
          country_code: "np",
          phone: "9800000000",
        }
        await api.post(
          `/store/carts/${cartId}`,
          { email: "coach@team.test", shipping_address: address },
          store
        )
        const { data: options } = await api.get(
          `/store/shipping-options?cart_id=${cartId}`,
          store
        )
        await api.post(
          `/store/carts/${cartId}/shipping-methods`,
          { option_id: options.shipping_options[0].id },
          store
        )
        const { data: payment } = await api.post(
          "/store/payment-collections",
          { cart_id: cartId },
          store
        )
        await api.post(
          `/store/payment-collections/${payment.payment_collection.id}/payment-sessions`,
          { provider_id: "pp_system_default" },
          store
        )
        const { data } = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          store
        )
        expect(data.type).toBe("order")
        return data.order
      }

      const getOrder = async (id: string) => {
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const { data } = await query.graph({
          entity: "order",
          fields: ["id", "total", "items.*", "payment_collections.*", "payment_collections.payments.id"],
          filters: { id },
        })
        return { ...data[0], total: Number(data[0].total) }
      }
      const open = (order: any) =>
        order.payment_collections
          .filter((c: any) => c.status !== "canceled")
          .map((c: any) => Number(c.amount))
      const lines = (order: any) =>
        order.items
          .map((i: any) => [i.product_title, i.variant_title, Number(i.quantity), Number(i.unit_price)])
          .sort()

      const reserved = async (product: any, title: string) => {
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const { data } = await query.graph({
          entity: "product_variant",
          fields: ["inventory_items.inventory.location_levels.reserved_quantity"],
          filters: { id: size(product, title) },
        })
        return data[0].inventory_items[0].inventory.location_levels.reduce(
          (sum: number, l: any) => sum + Number(l.reserved_quantity),
          0
        )
      }

      beforeEach(async () => {
        container = getContainer()
        const profile = await container
          .resolve(Modules.FULFILLMENT)
          .createShippingProfiles({ name: "Default", type: "default" })
        // The store's own region, channels, shipping options and keys.
        await syncStoreTopology(container)
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const one = async (entity: string, fields: string[], filters = {}) =>
          (await query.graph({ entity, fields, filters })).data[0]
        regionId = (await one("region", ["id"])).id
        const key = await one("api_key", ["token", "sales_channels.id"], {
          title: "Storefront: main",
        })
        main = key.sales_channels[0]
        store = { headers: { "x-publishable-api-key": key.token } }
        const location = await one("stock_location", ["id"])

        elsewhere = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Elsewhere" })
        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "owner@jpn.test" })
        owner = as(user.id, user.email)
        await setStaffAccess(container, [
          { email: user.email, full_access: true, sales_channel_ids: [] },
        ])

        const product = (title: string, prices: Record<string, number>) => ({
          title,
          status: "published" as const,
          shipping_profile_id: profile.id,
          options: [{ title: "Size", values: Object.keys(prices) }],
          sales_channels: [{ id: main.id }],
          variants: Object.entries(prices).map(([name, amount], rank) => ({
            title: name,
            sku: `${title}-${name}`,
            variant_rank: rank,
            manage_inventory: true,
            options: { Size: name },
            prices: [{ amount, currency_code: "npr" }],
          })),
        })
        const { result } = await createProductsWorkflow(container).run({
          input: {
            products: [
              product("Home jersey", { S: 1000, M: 1000, L: 1000 }),
              product("Keeper jersey", { M: 1200, L: 1200 }),
              product("Mixed jersey", { S: 900, XL: 1100 }),
              product("Scarf", { One: 300 }),
            ],
          },
        })
        ;[home, keeper, mixed, scarf] = result

        // Ten of each size.
        const { data: variants } = await query.graph({
          entity: "product_variant",
          fields: ["id", "inventory_items.inventory_item_id"],
          filters: { product_id: result.map((p: any) => p.id) },
        })
        await container.resolve(Modules.INVENTORY).createInventoryLevels(
          variants.map((v: any) => ({
            inventory_item_id: v.inventory_items[0].inventory_item_id,
            location_id: location.id,
            stocked_quantity: 10,
          }))
        )

        const setRole = (product_ids: string[], role: string) =>
          api.post("/admin/team-setup/products", { product_ids, role }, owner)
        await setRole([home.id, mixed.id], "player")
        await setRole([keeper.id], "goalkeeper")
      })

      const squad = () => [
        player(home, "M", "ASHA", "7"),
        player(home, "M", "बिना", "07"),
        player(home, "L", "Chandra", "10", 2),
        player(keeper, "L", "Dipa", "1"),
      ]
      const byQuantity = async () => {
        const cart = await newCart()
        const {
          data: { team_order },
        } = await addTeam({
          cart_id: cart.id,
          team_name: "Everest FC",
          jerseys: [
            { product_id: home.id, quantity: 4 },
            { product_id: keeper.id, quantity: 1 },
          ],
        })
        return { cart: await getCart(cart.id), id: team_order.id }
      }
      const withPlayers = async (cartId?: string, extra = {}) => {
        const cart_id = cartId ?? (await newCart()).id
        const { data } = await addTeam({
          cart_id,
          team_name: "Everest FC",
          jerseys: [
            { product_id: home.id, quantity: 4 },
            { product_id: keeper.id, quantity: 1 },
          ],
          players: squad(),
          ...extra,
        })
        return { cart: await getCart(cart_id), id: data.team_order.id }
      }

      it("orders with every player's details", async () => {
        const { cart, id } = await withPlayers()
        expect(lines(cart)).toEqual([
          ["Home jersey", "L", 2, 1000],
          ["Home jersey", "M", 2, 1000],
          ["Keeper jersey", "L", 1, 1200],
        ])
        // Not in the shop's list until it is ordered.
        expect(
          (await api.get("/admin/team-orders", owner)).data.team_orders
        ).toEqual([])
        expect(await refusal(admin(id))).toEqual([404, expect.any(String)])

        const order = await checkOut(cart.id)
        const { data } = await api.get("/admin/team-orders?q=everest", owner)
        expect(data.counts).toEqual({ ready: 1 })
        expect(data.team_orders).toEqual([
          expect.objectContaining({
            id,
            order_id: order.id,
            team_name: "Everest FC",
            customer: "Asha Rai",
            quantity: 5,
            filled: 5,
            goalkeepers: 1,
          }),
        ])
        const detail = await admin(id)
        expect(detail.players).toEqual(squad())
        expect(await reserved(home, "M")).toBe(2)

        // Spelling can be corrected; sizes are on the order.
        const [first, ...rest] = squad()
        const fixed = [{ ...first, name: "Asha R." }, ...rest]
        const saved = await admin(`${id}/players`, {
          revision: detail.revision,
          players: fixed,
        })
        expect(saved.players[0].name).toBe("Asha R.")
        expect(
          await refusal(
            admin(`${id}/players`, {
              revision: saved.revision,
              players: [{ ...first, variant_id: size(home, "S") }, ...rest],
            })
          )
        ).toEqual([400, expect.stringContaining("sizes are already")])
        expect((await admin(`${id}/status`, { status: "printing" })).status).toBe(
          "printing"
        )
      })

      it("takes quantities first and the details through a link", async () => {
        const { cart, id } = await byQuantity()
        expect(lines(cart)).toEqual([
          ["Home jersey", "Sizes to follow", 4, 1000],
          ["Keeper jersey", "Sizes to follow", 1, 1200],
        ])
        const order = await checkOut(cart.id)
        const before = await getOrder(order.id)
        expect(before.total).toBe(order.total)
        expect(await reserved(home, "M")).toBe(0)

        expect((await admin(id)).link).toBeNull()
        expect(await refusal(admin(`${id}/confirm`, {}))).toEqual([
          400,
          expect.stringContaining("4 ordered, but the list has 0"),
        ])
        const { link } = await admin(`${id}/link`, {})
        const token = link.url.replace("https://shop.test/team/", "")
        expect(token).toMatch(/^[\w-]{43}$/)
        const path = `/store/team-links/${token}`

        const { data } = await api.get(path, store)
        expect(JSON.stringify(data)).not.toMatch(/coach@|Newroad|9800|1000|price/)
        expect(data.team.jerseys[0].sizes.map((s: any) => s.title)).toEqual([
          "S",
          "M",
          "L",
        ])

        // An unfinished list can be saved, but not sent.
        const part = [player(home, null, "ASHA", "7")]
        const send = (body: any) => api.post(path, body, store)
        expect(
          await refusal(send({ revision: 1, players: part, submit: true }))
        ).toEqual([400, expect.stringContaining("Player 1")])
        await send({ revision: 1, players: part, submit: false })
        // Somebody with the old page open can't overwrite that.
        expect(
          await refusal(send({ revision: 1, players: squad(), submit: true }))
        ).toEqual([400, expect.stringContaining("Someone else")])
        const sent = await send({ revision: 2, players: squad(), submit: true })
        expect(sent.data.team.submitted).toBe(true)
        expect((await admin(id)).status).toBe("submitted")

        const confirmed = await admin(`${id}/confirm`, {})
        expect(confirmed).toMatchObject({
          status: "ready",
          sizes_on_order: true,
          link: null,
        })
        const after = await getOrder(order.id)
        expect(lines(after)).toEqual([
          ["Home jersey", "L", 2, 1000],
          ["Home jersey", "M", 2, 1000],
          ["Keeper jersey", "L", 1, 1200],
        ])
        expect(after.items.every((i: any) => i.requires_shipping)).toBe(true)
        expect(after.total).toBe(before.total)
        // Medusa opens a new collection for an amount not yet received, and
        // cancels the earlier one, so the same amount stays due once.
        expect(open(after)).toEqual([before.total])
        expect(await reserved(home, "M")).toBe(2)
        expect(await reserved(home, "L")).toBe(2)
        expect(await reserved(keeper, "L")).toBe(1)

        expect((await refusal(api.get(path, store)))[0]).toBe(404)
        expect(await refusal(admin(`${id}/confirm`, {}))).toEqual([
          400,
          expect.any(String),
        ])
      })

      /** Signed in, with an account of their own. */
      const customer = async (email: string) => {
        const { data: registered } = await api.post(
          "/auth/customer/emailpass/register",
          { email, password: "supersecret" }
        )
        const bearer = (token: string) => ({
          headers: { ...store.headers, authorization: `Bearer ${token}` },
        })
        await api.post("/store/customers", { email }, bearer(registered.token))
        const { data } = await api.post("/auth/customer/emailpass", {
          email,
          password: "supersecret",
        })
        return bearer(data.token)
      }

      it("shows the players to the customer who owns the order", async () => {
        const [buyer, stranger] = [
          await customer("coach@team.test"),
          await customer("other@team.test"),
        ]
        const { cart, id } = await byQuantity()
        await api.post(`/store/carts/${cart.id}/customer`, {}, buyer)
        const order = await checkOut(cart.id)

        const path = `/store/customers/me/team-orders?order_id=${order.id}`
        const teams = async (who: any) => (await api.get(path, who)).data.team_orders
        expect(await teams(buyer)).toEqual([
          expect.objectContaining({ status: "collecting", filled: 0, players: [] }),
        ])

        const { revision } = await admin(id)
        await admin(`${id}/players`, { revision, players: squad() })
        await admin(`${id}/link`, {})
        const [team] = await teams(buyer)
        expect(team).toMatchObject({
          team_name: "Everest FC",
          status: "submitted",
          filled: 5,
          players: squad(),
        })
        expect(team.jerseys.map((j: any) => [j.role, j.quantity])).toEqual([
          ["player", 4],
          ["goalkeeper", 1],
        ])
        expect(JSON.stringify(team)).not.toContain("link")

        expect(await teams(stranger)).toEqual([])
        expect((await refusal(teams(store)))[0]).toBe(401)
        expect(
          (await refusal(api.get("/store/customers/me/team-orders", buyer)))[0]
        ).toBe(400)
      })

      it("agrees on a design, which locks it and the list", async () => {
        const [buyer, stranger] = [
          await customer("coach@team.test"),
          await customer("other@team.test"),
        ]
        const { cart, id } = await byQuantity()
        await api.post(`/store/carts/${cart.id}/customer`, {}, buyer)
        const order = await checkOut(cart.id)
        const mine = async () =>
          (
            await api.get(
              `/store/customers/me/team-orders?order_id=${order.id}`,
              buyer
            )
          ).data.team_orders[0].conversation
        const answer = (body: any, who: any = buyer) =>
          api.post(`/store/customers/me/team-orders/${id}/answers`, body, who)
        const png = Buffer.from("89504e470d0a1a0a00", "hex")
        const send = (contents: Buffer[], text = "", who = owner) => {
          const form = new FormData()
          contents.forEach((c) => form.append("files", new Blob([new Uint8Array(c)]), "x.png"))
          form.append("text", text)
          return api.post(`/admin/team-orders/${id}/designs`, form, who)
        }
        const state = async () =>
          (await api.get("/admin/team-orders", owner)).data.team_orders[0].design

        expect(await state()).toBeNull()
        await answer({ kind: "message", text: "  We'd like blue sleeves " })
        expect(await state()).toBe("message")
        expect(await refusal(answer({ kind: "approval", version: 1 }))).toEqual([
          400,
          expect.stringContaining("newer design"),
        ])

        // Only real pictures, whatever they are called.
        expect(await refusal(send([Buffer.from("<html>")]))).toEqual([
          400,
          expect.stringContaining("PNG"),
        ])
        expect((await refusal(send([])))[0]).toBe(400)
        expect((await refusal(send(Array(7).fill(png))))[0]).toBe(400)

        const { data: first } = await send([png, png], "Blue sleeves")
        expect(first.conversation.latest_version).toBe(1)
        expect(await state()).toBe("waiting")
        const seen = await mine()
        expect(seen.entries.map((e: any) => [e.author, e.kind, e.text])).toEqual([
          ["customer", "message", "We'd like blue sleeves"],
          ["shop", "design", "Blue sleeves"],
        ])
        expect(seen.entries[1].images).toHaveLength(2)
        expect(JSON.stringify(seen)).not.toMatch(/staff_name|owner@/)

        expect((await refusal(answer({ kind: "changes", version: 1 })))[0]).toBe(400)
        await answer({ kind: "changes", version: 1, text: "Darker blue" })
        expect(await state()).toBe("changes")
        await send([png])
        expect((await refusal(answer({ kind: "approval", version: 1 })))[0]).toBe(400)

        // Nobody else can read or answer.
        for (const [who, status] of [[stranger, 404], [store, 401]]) {
          expect(
            (await refusal(answer({ kind: "approval", version: 2 }, who)))[0]
          ).toBe(status)
        }
        const user = await container
          .resolve(Modules.USER)
          .createUsers({ email: "elsewhere@jpn.test" })
        await setStaffAccess(container, [
          { email: user.email, full_access: false, sales_channel_ids: [elsewhere.id] },
        ])
        const outsider = as(user.id, user.email)
        const path = `/admin/team-orders/${id}`
        for (const refused of [
          () => api.get(`${path}/conversation`, outsider),
          () => api.post(`${path}/messages`, { text: "Hi" }, outsider),
          () => api.post(`${path}/reopen`, {}, outsider),
          () => send([png], "", outsider),
        ]) {
          expect([403, 404]).toContain((await refusal(refused()))[0])
        }

        // The list is still empty, so it stays open after the approval.
        const { data: approved } = await answer({ kind: "approval", version: 2 })
        expect(approved.conversation).toMatchObject({
          approved_version: 2,
          closed: true,
          list_locked: false,
        })
        expect(await state()).toBe("approved")
        const players = (revision: number) =>
          admin(`${id}/players`, { revision, players: squad() })
        const { revision } = await players(1)
        expect(await refusal(players(revision))).toEqual([
          400,
          expect.stringContaining("design is approved"),
        ])
        const { link } = await admin(`${id}/link`, {})
        const token = link.url.split("/").pop()
        expect(
          (await api.get(`/store/team-links/${token}`, store)).data.team.locked
        ).toBe(true)
        for (const refused of [
          () => send([png]),
          () => api.post(`${path}/messages`, { text: "Hi" }, owner),
          () => answer({ kind: "message", text: "Wait" }),
          () => answer({ kind: "approval", version: 2 }),
        ]) {
          expect((await refusal(refused()))[0]).toBe(400)
        }

        const { data: reopened } = await api.post(`${path}/reopen`, {}, owner)
        expect(reopened.conversation).toMatchObject({
          approved_version: null,
          closed: false,
          list_locked: false,
        })
        await players(revision)
        await answer({ kind: "approval", version: 2 })
        // Putting the sizes on the order is still possible.
        expect((await admin(`${id}/confirm`, {})).status).toBe("ready")
        expect((await mine()).list_locked).toBe(true)
      })

      it("says which sizes are short, and leaves the order alone", async () => {
        const cart = await newCart()
        const { data } = await addTeam({
          cart_id: cart.id,
          team_name: "Big team",
          jerseys: [{ product_id: home.id, quantity: 12 }],
        })
        const order = await checkOut(cart.id)
        const id = data.team_order.id
        await admin(`${id}/players`, {
          revision: 1,
          players: [player(home, "S", "All", "", 12)],
        })
        expect(await refusal(admin(`${id}/confirm`, {}))).toEqual([
          400,
          "Not enough stock. Home jersey, S: 12 needed, 10 in stock.",
        ])
        expect(lines(await getOrder(order.id))).toEqual([
          ["Home jersey", "Sizes to follow", 12, 1000],
        ])
        await admin(`${id}/confirm`, { allow_backorder: true })
        expect(lines(await getOrder(order.id))).toEqual([
          ["Home jersey", "S", 12, 1000],
        ])
        expect(await reserved(home, "S")).toBe(12)
      })

      it("keeps a promotion and the payment when the sizes are added", async () => {
        await createPromotionsWorkflow(container).run({
          input: {
            promotionsData: [
              {
                code: "TEAM10",
                type: "standard",
                status: "active",
                application_method: {
                  type: "percentage",
                  target_type: "items",
                  allocation: "across",
                  value: 10,
                  currency_code: "npr",
                },
              } as any,
            ],
          },
        })
        const { cart, id } = await byQuantity()
        await api.post(`/store/carts/${cart.id}`, { promo_codes: ["TEAM10"] }, store)
        expect((await getCart(cart.id)).discount_total).toBe(520)
        const order = await checkOut(cart.id)
        // Paid in full, as an eSewa order is.
        const [collection] = (await getOrder(order.id)).payment_collections
        await api.post(
          `/admin/payments/${collection.payments[0].id}/capture`,
          {},
          owner
        )
        await admin(`${id}/players`, { revision: 1, players: squad() })
        const { order: confirmed } = await admin(`${id}/confirm`, {})
        expect(confirmed.payment_status).toBe("captured")
        const after = await getOrder(order.id)
        expect(after.total).toBe(order.total)
        expect(after.items).toHaveLength(3)
        expect(after.payment_collections.map((c: any) => c.id)).toEqual([
          collection.id,
        ])
      })

      it("replaces and removes a team order as a whole", async () => {
        const first = await withPlayers()
        const cartId = first.cart.id
        await api.post(
          `/store/carts/${cartId}/line-items`,
          { variant_id: size(home, "M"), quantity: 1 },
          store
        )
        // The single jersey stays apart from the team's.
        expect((await getCart(cartId)).items).toHaveLength(4)

        const teamLine = first.cart.items[0]
        const line = `/store/carts/${cartId}/line-items/${teamLine.id}`
        expect((await refusal(api.post(line, { quantity: 9 }, store)))[0]).toBe(400)
        expect((await refusal(api.post(`${line}/`, { quantity: 9 }, store)))[0]).not.toBe(200)
        expect((await refusal(api.delete(line, store)))[0]).toBe(400)
        expect(
          (
            await refusal(
              api.post(
                `/store/carts/${cartId}/line-items`,
                {
                  variant_id: size(home, "M"),
                  quantity: 1,
                  metadata: { team_order_id: first.id },
                },
                store
              )
            )
          )[0]
        ).toBe(400)

        // Too many for the stock: the earlier team order stays.
        expect(
          (
            await refusal(
              withPlayers(cartId, {
                replaces: first.id,
                jerseys: [{ product_id: home.id, quantity: 11 }],
                players: [player(home, "M", "Many", "", 11)],
              })
            )
          )[0]
        ).toBe(400)
        expect((await getCart(cartId)).items).toHaveLength(4)
        expect(
          (
            await api.get(
              `/store/team-orders/${first.id}?cart_id=${cartId}`,
              store
            )
          ).data.team_order.players
        ).toEqual(squad())

        const second = await withPlayers(cartId, {
          replaces: first.id,
          jerseys: [{ product_id: home.id, quantity: 1 }],
          players: [player(home, "S", "Solo", "9")],
        })
        expect(lines(second.cart)).toEqual([
          ["Home jersey", "M", 1, 1000],
          ["Home jersey", "S", 1, 1000],
        ])
        await api.delete(
          `/store/team-orders/${second.id}?cart_id=${cartId}`,
          store
        )
        expect(lines(await getCart(cartId))).toEqual([
          ["Home jersey", "M", 1, 1000],
        ])
      })

      it("refuses what does not add up", async () => {
        const cart_id = (await newCart()).id
        const refuses = async (body: any) => {
          const [status, message] = await refusal(
            addTeam({ cart_id, team_name: "X", ...body })
          )
          expect(status).toBe(400)
          return message
        }
        const four = [{ product_id: home.id, quantity: 4 }]
        expect(
          await refuses({ jerseys: [{ product_id: scarf.id, quantity: 1 }] })
        ).toContain("can't be ordered for a team")
        expect(
          await refuses({ jerseys: four, players: [player(home, "M", "A", "1")] })
        ).toContain("4 ordered, but the list has 1")
        expect(
          await refuses({ jerseys: four, players: [player(home, "M", "=A1", "1", 4)] })
        ).toBe("Player 1: check the name")
        expect(
          await refuses({
            jerseys: four,
            players: [{ ...player(home, "M", "A", "1", 4), variant_id: size(keeper, "M") }],
          })
        ).toContain("size does not exist")
        expect(
          await refuses({ jerseys: [{ product_id: mixed.id, quantity: 2 }] })
        ).toContain("different amount in some sizes")
        expect((await getCart(cart_id)).items).toEqual([])
      })

      it("applies the shop's minimum, printing charge and discount", async () => {
        await api.post(
          "/admin/team-setup",
          {
            min_quantity: 3,
            printing_charge: 150,
            discount_percent: 10,
            discount_from: 5,
          },
          owner
        )
        const cart_id = (await newCart()).id
        const two = [{ product_id: home.id, quantity: 2 }]
        expect(
          await refusal(addTeam({ cart_id, team_name: "X", jerseys: two }))
        ).toEqual([400, "A team order starts at 3 jerseys"])
        const { cart } = await withPlayers(cart_id)
        expect(lines(cart)).toEqual([
          ["Home jersey", "L", 2, 1050],
          ["Home jersey", "M", 2, 1050],
          ["Keeper jersey", "L", 1, 1230],
        ])
        const order = await checkOut(cart_id)
        expect(order.item_total).toBe(4 * 1050 + 1230)
      })

      it("shows limited staff their own channels only", async () => {
        const users = container.resolve(Modules.USER)
        const [here, there] = await users.createUsers([
          { email: "here@jpn.test" },
          { email: "there@jpn.test" },
        ])
        await setStaffAccess(container, [
          { email: here.email, full_access: false, sales_channel_ids: [main.id] },
          {
            email: there.email,
            full_access: false,
            sales_channel_ids: [elsewhere.id],
          },
        ])
        const { cart, id } = await byQuantity()
        const mine = as(here.id, here.email)
        const other = as(there.id, there.email)
        // Still in a bag: nobody's.
        expect((await refusal(admin(id, undefined, mine)))[0]).toBe(404)
        await checkOut(cart.id)

        const count = async (who: any) =>
          (await api.get("/admin/team-orders", who)).data.count
        expect([await count(mine), await count(other)]).toEqual([1, 0])
        expect((await admin(id, undefined, mine)).id).toBe(id)
        for (const path of ["", "/link", "/confirm", "/players", "/status"]) {
          const request = path
            ? api.post(`/admin/team-orders/${id}${path}`, {}, other)
            : api.get(`/admin/team-orders/${id}`, other)
          expect([path, (await refusal(request))[0]]).toEqual([path, 404])
        }
        expect((await admin(`${id}/link`, {}, mine)).link).not.toBeNull()
        expect((await refusal(api.get("/admin/team-setup", mine)))[0]).toBe(403)
      })
    })
  },
})
