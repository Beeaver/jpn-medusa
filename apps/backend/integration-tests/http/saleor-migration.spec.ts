import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { disconnect } from "../../src/lib/saleor-migration/connection"
import { removeOrderHistory } from "../../src/lib/saleor-migration/steps/order-history"
import { STEPS } from "../../src/lib/saleor-migration/types"
import { SaleorFixture } from "./saleor-fixture"

jest.setTimeout(180_000)

const URL = "/admin/saleor-migration"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const saleor = new SaleorFixture()
    let container: MedusaContainer
    let admin: { headers: Record<string, string> }
    const anyStatus = { validateStatus: () => true }

    const run = async (steps: readonly string[] = STEPS) => {
      const started = await api.post(`${URL}/runs`, { steps }, { ...admin, ...anyStatus })
      expect([started.status, started.data.message]).toEqual([200, undefined])
      for (;;) {
        const { data } = await api.get(URL, admin)
        if (!data.running) {
          return data.steps
        }
        await new Promise((done) => setTimeout(done, 100))
      }
    }
    const graph = async (entity: string, fields: string[], filters: any = {}) => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({ entity, fields, filters } as any)
      // Totals are BigNumber objects until they are serialised.
      return JSON.parse(JSON.stringify(data)) as any[]
    }
    // Medusa's image addresses point at port 9000, where nothing listens in tests.
    const failedChecks = (steps: any) =>
      steps.verify.checks.filter((c: any) => !c.ok && !c.label.includes("images"))
    const problems = (step: any) => step.issues.filter((i: any) => i.level === "error")
    const signIn = (email: string, password: string) =>
      api.post("/auth/customer/emailpass", { email, password }, anyStatus)
    const count = async (table: string) => {
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      const [row] = await pg(table).whereNull("deleted_at").count("* as n")
      return Number(row.n)
    }
    const totals = () =>
      Promise.all(
        ["product_category", "product_collection", "product", "product_variant", "price", "inventory_item", "inventory_level", "customer", "customer_address", "provider_identity", "order", "image", "payment_collection", "payment", "capture", "refund", "fulfillment", "fulfillment_item", "saleor_archive_record"].map(count)
      )

    // The runner restores the database after every test, and each stage of a
    // migration builds on the one before. So the stages share one test.
    const stages: [string, () => Promise<void>][] = []
    const stage = (name: string, test: () => Promise<void>) => stages.push([name, test])

    beforeAll(async () => {
      container = getContainer()
      await saleor.start()
      const fulfillment = container.resolve(Modules.FULFILLMENT)
      if (!(await fulfillment.listShippingProfiles()).length) {
        await fulfillment.createShippingProfiles({ name: "Default", type: "default" })
      }
      await syncStoreTopology(container)

      const user = await container.resolve(Modules.USER).createUsers({ email: "admin@example.com" })
      const auth = container.resolve(Modules.AUTH)
      await auth.register("emailpass", { body: { email: "admin@example.com", password: "admin" } } as any)
      const [identity] = await auth.listAuthIdentities({
        provider_identities: { entity_id: "admin@example.com" },
      } as any)
      await auth.updateAuthIdentities({ id: identity.id, app_metadata: { user_id: user.id } })
      const { data } = await api.post("/auth/user/emailpass", {
        email: "admin@example.com",
        password: "admin",
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }
    })

    afterAll(async () => {
      await disconnect()
      await saleor.stop()
    })

    it("needs an admin sign-in", async () => {
      for (const [method, path] of [
        ["get", ""],
        ["post", "/connection"],
        ["delete", "/connection"],
        ["post", "/overview"],
        ["post", "/settings"],
        ["post", "/runs"],
        ["delete", "/runs"],
      ]) {
        const { status } = await api.request({ method, url: `${URL}${path}`, ...anyStatus })
        expect(status).toBe(401)
      }
    })

    it("explains connection problems without repeating the password", async () => {
      const wrong = await api.post(
        `${URL}/connection`,
        { ...saleor.credentials, database: "nope", password: "s3cret-value" },
        { ...admin, ...anyStatus }
      )
      expect(wrong.status).toBe(400)
      expect(JSON.stringify(wrong.data)).not.toContain("s3cret-value")
      const invalid = await api.post(
        `${URL}/connection`,
        { ...saleor.credentials, port: "s3cret-value" },
        { ...admin, ...anyStatus }
      )
      expect(invalid.data.message).toBe("Check these fields: port.")
      const early = await api.post(`${URL}/runs`, { steps: STEPS }, { ...admin, ...anyStatus })
      expect(early.data.message).toBe("Connect to the Saleor database first.")
    })

    stage("connects, and shows what is there before importing", async () => {
      const { data: connected } = await api.post(`${URL}/connection`, saleor.credentials, admin)
      expect(connected.connection.database).toBe(saleor.database)
      expect(connected.connection.password).toBeUndefined()

      const { data } = await api.post(`${URL}/overview`, {}, admin)
      expect(data.settings.channels).toEqual(["main", "pokhara"])
      const location = (name: string) => data.locations.find((l: any) => l.name.includes(name)).id
      expect(data.settings.warehouses).toEqual({
        "00000000-0000-0000-0000-000000000001": location("Kathmandu"),
        "00000000-0000-0000-0000-000000000002": location("Pokhara"),
        "00000000-0000-0000-0000-000000000003": location("Kathmandu"),
      })
      expect(data.overview.staffGroups).toEqual([
        { name: "Pokhara staff", channels: ["pokhara"], members: 1 },
      ])
      expect(
        Object.fromEntries(data.overview.counts.map((c: any) => [c.kind, [c.total, c.migrated]]))
      ).toEqual({
        category: [3, 0],
        collection: [2, 0],
        product: [4, 0],
        variant: [7, 0],
        image: [3, 0],
        customer: [4, 0],
        order: [5, 0],
      })
      expect(data.overview.notes).toContain("Payment plugins switched on in Saleor: Dummy (Main).")
      data.settings.orderMonths = 12

      const bad = await api.post(
        `${URL}/settings`,
        { ...data.settings, mediaBaseUrl: "http://127.0.0.1:1/none" },
        { ...admin, ...anyStatus }
      )
      expect(bad.status).toBe(400)
      await api.post(`${URL}/settings`, { ...data.settings, mediaBaseUrl: saleor.mediaBaseUrl }, admin)
      expect(await count("product")).toBe(0)
    })

    stage("imports everything, and only reads from Saleor", async () => {
      // Someone signed up on beta with an email they may not own.
      await container.resolve(Modules.CUSTOMER).createCustomers({
        email: "claimed@example.com",
        has_account: true,
      })
      const auth = container.resolve(Modules.AUTH)
      await auth.register("emailpass", {
        body: { email: "claimed@example.com", password: "intruder" },
      } as any)

      const before = await saleor.checksum()
      const steps = await run()
      expect(await saleor.checksum()).toBe(before)
      expect(
        STEPS.map((name) => [name, steps[name].status, steps[name].failed, steps[name].error])
      ).toEqual(STEPS.map((name) => [name, "done", 0, undefined]))
      expect(failedChecks(steps)).toEqual([])
    })

    stage("keeps product details, channels, prices and stock", async () => {
      const [arg] = await graph(
        "product",
        ["*", "categories.handle", "collection.handle", "tags.value", "images.url", "sales_channels.name", "options.values.value", "variants.*", "variants.prices.*", "variants.inventory_items.inventory.location_levels.*", "variants.inventory_items.inventory.location_levels.stock_locations.name"],
        { handle: "argentina-home-26" }
      )
      expect(arg).toMatchObject({
        title: "Argentina Home 26",
        description: "Home kit\n2026",
        status: "published",
        weight: 250,
        categories: [{ handle: "club" }],
        collection: { handle: "player-grade-jersey" },
      })
      expect(arg.metadata.seo_title).toBe("Argentina jersey")
      expect(arg.tags.map((t: any) => t.value).sort()).toEqual([
        "collection:new-arrivals",
        "collection:player-grade-jersey",
      ])
      expect(arg.sales_channels.map((c: any) => c.name).sort()).toEqual([
        "Jersey Pasal Nepal Web",
        "Pokhara",
      ])
      expect(arg.images.every((i: any) => i.url.includes("/static/"))).toBe(true)
      const variants = [...arg.variants].sort((a: any, b: any) => a.variant_rank - b.variant_rank)
      expect(variants.map((v: any) => [v.title, v.sku, v.metadata.saleor_sku])).toEqual([
        ["S", "ARG-FULL-1", "arg full 1"],
        ["M", "ARG-FULL-2", "arg full 2"],
        ["M (2)", "ARG-FULL-1-2", "ARG  FULL 1"],
      ])
      expect(variants[0].prices.map((p: any) => [p.amount, p.currency_code])).toEqual([[1500, "npr"]])
      const levels = variants[0].inventory_items[0].inventory.location_levels
      expect(levels.map((l: any) => l.stocked_quantity).sort((a: number, b: number) => a - b)).toEqual([4, 12])

      const [mug] = await graph("product", ["status", "sales_channels.id"], { handle: "draft-mug" })
      expect(mug).toMatchObject({ status: "draft", sales_channels: [] })
      const [club] = await graph("product_category", ["parent_category.handle"], { handle: "club" })
      expect(club.parent_category.handle).toBe("jerseys")
    })

    stage("lets customers sign in with their Saleor password", async () => {
      expect((await signIn("sita@example.com", "wrong")).status).toBe(401)
      expect((await signIn("sita@example.com", "old-password")).status).toBe(200)
      // The first sign-in replaced the hash; the password still works.
      const [identity] = await container.resolve(Modules.AUTH).listProviderIdentities({
        entity_id: "sita@example.com",
      })
      expect(identity.provider_metadata!.password).not.toContain("pbkdf2")
      expect((await signIn("sita@example.com", "old-password")).status).toBe(200)

      expect((await signIn("off@example.com", "old-password")).status).toBe(401)
      expect((await signIn("staff@example.com", "old-password")).status).toBe(401)
      expect((await signIn("reset@example.com", "!unusable")).status).toBe(401)
      expect((await signIn("claimed@example.com", "intruder")).status).toBe(401)
      expect((await signIn("claimed@example.com", "owner-password")).status).toBe(200)
    })

    stage("keeps orders with their number, date, channel, customer and total", async () => {
      const orders = await graph("order", ["*", "total", "summary.*", "items.*", "customer.email", "sales_channel.name", "shipping_methods.name"])
      const byNumber = Object.fromEntries(orders.map((o) => [o.display_id, o]))
      expect(Object.keys(byNumber).sort()).toEqual(["5001", "5002", "5003", "5005"])
      const [jersey] = await graph("product", ["thumbnail"], { handle: "argentina-home-26" })
      expect(jersey.thumbnail).toBeTruthy()
      expect(byNumber[5001].items[0].thumbnail).toBe(jersey.thumbnail)
      expect(byNumber[5001]).toMatchObject({
        status: "completed",
        total: 3150,
        customer: { email: "sita@example.com" },
        sales_channel: { name: "Jersey Pasal Nepal Web" },
        shipping_methods: [{ name: "Inside Valley" }],
      })
      expect(byNumber[5002]).toMatchObject({
        status: "pending",
        total: 1400,
        sales_channel: { name: "Pokhara" },
      })
      expect(byNumber[5003]).toMatchObject({ status: "canceled", total: 1750, customer_id: null, email: "guest@example.com" })
      const age = Date.now() - new Date(byNumber[5001].created_at).getTime()
      expect(Math.round(age / 86_400_000)).toBe(30)
    })

    /** Stock of size M in Pokhara, where order 5002 waits. */
    const pokharaStock = async () => {
      const [m] = await graph(
        "product_variant",
        ["inventory_items.inventory.location_levels.*", "inventory_items.inventory.location_levels.stock_locations.name"],
        { sku: "ARG-FULL-2" }
      )
      const level = m.inventory_items[0].inventory.location_levels.find((l: any) =>
        /pokhara/i.test(l.stock_locations[0].name)
      )
      return [level.stocked_quantity, level.reserved_quantity]
    }

    stage("sets stock aside for open orders", async () => {
      // Saleor has 3, of which 1 is promised to order 5002.
      expect(await pokharaStock()).toEqual([3, 1])
      const reservations = await graph("reservation", ["quantity", "line_item_id"])
      expect(reservations).toHaveLength(1)

      // Neither step may count it twice.
      await run(["orders"])
      await run(["stock"])
      expect(await pokharaStock()).toEqual([3, 1])
    })

    stage("lets staff fulfill an open order, and keeps that on the next run", async () => {
      const { data } = await api.get("/admin/orders?limit=50&fields=id,display_id,*items", admin)
      const order = data.orders.find((o: any) => o.display_id === 5002)
      const { data: found } = await api.get("/admin/stock-locations", admin)
      const { id: location_id } = found.stock_locations.find((l: any) => /pokhara/i.test(l.name))
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      await api.post(
        `/admin/orders/${order.id}/fulfillments`,
        { location_id, items: [{ id: order.items[0].id, quantity: 1 }] },
        admin
      )
      const { fulfillment_id: fulfillmentId } = await pg("order_fulfillment")
        .where({ order_id: order.id })
        .first("fulfillment_id")
      expect(await pokharaStock()).toEqual([2, 0])

      const steps = await run(["orders"])
      expect(steps.orders.failed).toBe(0)
      expect(await pokharaStock()).toEqual([2, 0])

      // Canceling opens the order again. Medusa sets the item aside itself then.
      await api.post(`/admin/orders/${order.id}/fulfillments/${fulfillmentId}/cancel`, {}, admin)
      expect(await pokharaStock()).toEqual([3, 1])
      await run(["stock", "orders"])
      expect(await pokharaStock()).toEqual([3, 1])
      await pg("order_fulfillment").where({ fulfillment_id: fulfillmentId }).delete()
      await pg("fulfillment_item").where({ fulfillment_id: fulfillmentId }).delete()
      await pg("fulfillment").where({ id: fulfillmentId }).delete()
    })

    const orderHistory = async () => {
      const { data } = await api.get(
        "/admin/orders?limit=50&fields=id,display_id,payment_status,fulfillment_status,metadata,*payment_collections.payments,*payment_collections.payments.refunds,*fulfillments,*fulfillments.labels,*fulfillments.items,*items.detail,summary",
        admin
      )
      return Object.fromEntries(data.orders.map((o: any) => [o.display_id, o])) as Record<string, any>
    }
    const stock = () =>
      graph("inventory_level", ["id", "stocked_quantity", "reserved_quantity"]).then((levels) =>
        levels.sort((a, b) => a.id.localeCompare(b.id))
      )

    stage("shows how orders were paid and handed over", async () => {
      const orders = await orderHistory()
      expect(
        Object.values(orders).map((o) => [o.display_id, o.payment_status, o.fulfillment_status])
      ).toEqual(
        expect.arrayContaining([
          [5001, "captured", "shipped"],
          [5002, "not_paid", "not_fulfilled"],
          [5003, "refunded", "canceled"],
          [5005, "partially_refunded", "delivered"],
        ])
      )
      const [paid] = orders[5001].payment_collections[0].payments
      expect(orders[5001].payment_collections[0].payments).toHaveLength(1)
      expect(paid).toMatchObject({
        amount: 3150,
        provider_id: "pp_not-recorded_saleor",
        metadata: { saleor_method: "Recorded by hand", saleor_reference: "ESW-77" },
      })
      expect(paid.captured_at).toBeTruthy()
      expect(orders[5001].metadata.saleor_details).toEqual({ esewa_ref: "000AWE" })
      expect(orders[5001].fulfillments[0].labels[0].tracking_number).toBe("TRK-1")
      expect(orders[5001].fulfillments[0].items[0]).toMatchObject({ quantity: 2, inventory_item_id: null })
      expect(orders[5001].items[0].detail).toMatchObject({ fulfilled_quantity: 2, shipped_quantity: 2 })
      expect(orders[5003].payment_collections[0].payments[0].refunds.map((r: any) => r.amount)).toEqual([1750])
      const [cash] = orders[5005].payment_collections[0].payments
      expect([cash.amount, cash.refunds[0].amount, cash.metadata.saleor_method]).toEqual([1500, 500, "Cash"])
      expect(cash.provider_id).toBe("pp_cash_saleor")
      expect(orders[5005].metadata.saleor_payment_method).toBe("Cash")
      expect(orders[5005].fulfillments.map((f: any) => f.metadata.saleor_status).sort()).toEqual([
        "fulfilled",
        "returned",
      ])
      expect(orders[5005].summary).toMatchObject({ paid_total: 1000, pending_difference: 2000 })
    })

    stage("counts imported orders in the sales report", async () => {
      const { data } = await api.get("/admin/sales-report?period=month", admin)
      const sum = (key: string) =>
        data.periods.reduce((total: number, p: any) => total + p.total[key], 0)
      // 3,150 + 1,400 + 3,000 less the 500 given back; one jersey was returned.
      expect(["orders", "products", "amount", "delivery"].map(sum)).toEqual([3, 4, 7050, 150])
      expect(data.periods.reduce((total: number, p: any) => total + p.canceled, 0)).toBe(1)
    })

    stage("archives everything else, without passwords and keys", async () => {
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      const all = JSON.stringify(await pg("saleor_archive_record").select("table", "data"))
      expect(all).not.toMatch(/LEAK-|pbkdf2|"password"/)
      const { data } = await api.get("/admin/saleor-archive", admin)
      const rows = Object.fromEntries(data.tables.map((t: any) => [t.table, t.rows]))
      expect(rows).toMatchObject({ order_order: 6, discount_translation: 2, site_note: 1, app_app: 1 })
      expect(rows.app_apptoken).toBeUndefined()
      const found = await api.get("/admin/saleor-archive/order_order?q=5004", admin)
      expect([found.data.count, found.data.rows[0].data.status]).toEqual([1, "draft"])
      const newest = await api.get("/admin/saleor-archive/order_order", admin)
      expect(newest.data.rows.map((r: any) => r.data.number)).toEqual([5004, 5002, 5005, 5003, 5001, 4000])

      const order = (await orderHistory())[5001]
      const { data: { history } } = await api.get(`/admin/orders/${order.id}/saleor-history`, admin)
      expect(history.timeline.map((e: any) => [e.type, e.by, e.text])).toEqual([
        ["placed", "Sita Rai", ""],
        ["note_added", "Staff", "Call before delivery"],
      ])
      expect(history.payments.map((p: any) => [p.gateway, p.steps.length]).sort()).toEqual([
        ["manual", 1],
        ["mirumee.payments.dummy", 0],
      ])
      const [customer] = await graph("customer", ["id"], { email: "sita@example.com", has_account: true })
      const note = await api.get(`/admin/customers/${customer.id}/saleor-history`, admin)
      expect(note.data.history).toMatchObject({ note: "" })
      const [arg] = await graph("product", ["metadata"], { handle: "argentina-home-26" })
      expect(arg.metadata).toMatchObject({ saleor_id: "1", saleor_attributes: { Team: "Argentina, Messi" } })
    })

    stage("fills in payments and fulfillments on orders imported without them", async () => {
      const [before, history, levels] = [await totals(), await orderHistory(), await stock()]
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      await removeOrderHistory(pg, Object.values(history).map((o) => o.id))
      await pg("order_item").update({ fulfilled_quantity: 0, raw_fulfilled_quantity: '{"value":"0"}' })
      await pg("saleor_migration_entry").where("kind", "order").update({ data: null })

      const steps = await run(["orders", "verify"])
      expect([steps.orders.created, steps.orders.updated, steps.orders.failed]).toEqual([0, 4, 0])
      expect(failedChecks(steps)).toEqual([])
      expect(await totals()).toEqual(before)
      const after = await orderHistory()
      for (const number of Object.keys(history)) {
        expect(after[number].id).toBe(history[number].id)
        expect(after[number].payment_status).toBe(history[number].payment_status)
        expect(after[number].fulfillment_status).toBe(history[number].fulfillment_status)
      }
      expect(await stock()).toEqual(levels)
    })

    stage("creates nothing twice when run again", async () => {
      const before = await totals()
      const steps = await run()
      expect(await totals()).toEqual(before)
      for (const name of STEPS) {
        expect([name, steps[name].created, steps[name].updated, steps[name].failed]).toEqual([name, 0, 0, 0])
      }
    })

    stage("recognises migrated items even when its own records are lost", async () => {
      const before = await totals()
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      await pg("saleor_migration_entry").where("kind", "!=", "image").delete()
      const steps = await run()
      for (const name of STEPS) {
        expect([name, steps[name].status, steps[name].failed]).toEqual([name, "done", 0])
        expect([name, steps[name].created]).toEqual([name, 0])
      }
      expect(await totals()).toEqual(before)
    })

    stage("carries over what changed in Saleor since", async () => {
      await saleor.query(`
        UPDATE product_product SET name = 'Argentina Home 2026' WHERE id = 1;
        UPDATE product_productvariantchannellisting SET price_amount = 1700 WHERE variant_id = 1 AND channel_id = 1;
        UPDATE product_productvariant SET name = 'XL' WHERE id = 2;
        UPDATE product_productvariantchannellisting SET price_amount = 0, discounted_price_amount = 0 WHERE variant_id = 2;
        INSERT INTO product_productvariant (product_id, name, sku, sort_order) VALUES (1, 'XXL', 'arg full 9', 9);
        INSERT INTO product_productvariantchannellisting (variant_id, channel_id, price_amount) VALUES (8, 1, 1500);
        DELETE FROM product_productvariant WHERE id = 3;
        DELETE FROM product_product WHERE id = 2;
        UPDATE warehouse_stock SET quantity = 20 WHERE id = 1;
        UPDATE order_order SET status = 'fulfilled', total_charged_amount = 1400 WHERE number = 5002;
        INSERT INTO payment_transactionitem (order_id, app_identifier, psp_reference, charged_value)
          VALUES ('10000000-0000-0000-0000-000000000002', 'app:7:esewa', '00AB', 1400);
        UPDATE order_fulfillment SET status = 'fulfilled' WHERE order_id = '10000000-0000-0000-0000-000000000002';
        UPDATE order_orderline SET quantity_fulfilled = 1 WHERE order_id = '10000000-0000-0000-0000-000000000002';
        UPDATE account_user SET last_name = 'Gurung' WHERE id = 1;
      `)
      const steps = await run()
      expect(STEPS.map((name) => [name, steps[name].status, problems(steps[name])])).toEqual(
        STEPS.map((name) => [name, "done", []])
      )
      expect(failedChecks(steps)).toEqual([])

      const [arg] = await graph("product", ["title", "options.values.value", "variants.title", "variants.sku", "variants.prices.amount", "variants.options.value", "variants.metadata"], { handle: "argentina-home-26" })
      expect(arg.title).toBe("Argentina Home 2026")
      const sizes = Object.fromEntries(arg.variants.map((v: any) => [v.title, [v.options[0].value, v.prices[0]?.amount]]))
      expect(sizes).toEqual({ S: ["S", 1700], XL: ["XL", undefined], XXL: ["XXL", 1500] })
      expect(arg.options[0].values.map((v: any) => v.value).sort()).toEqual(["S", "XL", "XXL"])
      const [boots] = await graph("product", ["status"], { handle: "predator-boots" })
      expect(boots.status).toBe("draft")
      const orders = await graph("order", ["display_id", "status"])
      expect(orders).toHaveLength(4)
      expect(orders.find((o) => o.display_id === 5002).status).toBe("completed")
      const late = (await orderHistory())[5002]
      expect([late.payment_status, late.fulfillment_status]).toEqual(["captured", "shipped"])
      expect(late.payment_collections[0].payments[0].metadata.saleor_method).toBe("eSewa")
      expect(await graph("reservation", ["id"])).toHaveLength(0)
      // The password set by the first sign-in survived the update.
      expect((await signIn("sita@example.com", "old-password")).status).toBe(200)
    })

    stage("records a refund of an imported payment without a payment provider", async () => {
      const order = (await orderHistory())[5001]
      const { data } = await api.post(
        `/admin/payments/${order.payment_collections[0].payments[0].id}/refund`,
        { amount: 100 },
        admin
      )
      expect(data.payment.refunds).toHaveLength(1)

      // The next run must not wipe it.
      const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
      await pg("saleor_migration_entry").where("kind", "order").update({ data: null })
      await run(["orders"])
      const [payment] = (await orderHistory())[5001].payment_collections[0].payments
      expect(payment.refunds.map((r: any) => r.amount)).toEqual([100])
    })

    it("migrates a store, then keeps it up to date", async () => {
      for (const [name, test] of stages) {
        try {
          await test()
        } catch (error) {
          ;(error as Error).message = `${name}: ${(error as Error).message}`
          throw error
        }
      }
    })
  },
})
