import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { syncStoreTopology } from "../../src/lib/channels/sync"
import { disconnect } from "../../src/lib/saleor-migration/connection"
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
        ["product_category", "product_collection", "product", "product_variant", "price", "inventory_item", "inventory_level", "customer", "customer_address", "provider_identity", "order", "image"].map(count)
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
        order: [3, 0],
      })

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
      expect(Object.keys(byNumber).sort()).toEqual(["5001", "5002", "5003"])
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
        INSERT INTO product_productvariant (product_id, name, sku, sort_order) VALUES (1, 'XXL', 'arg full 9', 9);
        INSERT INTO product_productvariantchannellisting (variant_id, channel_id, price_amount) VALUES (8, 1, 1500);
        DELETE FROM product_productvariant WHERE id = 3;
        DELETE FROM product_product WHERE id = 2;
        UPDATE warehouse_stock SET quantity = 20 WHERE id = 1;
        UPDATE order_order SET status = 'fulfilled', total_charged_amount = 1400 WHERE number = 5002;
        UPDATE account_user SET last_name = 'Gurung' WHERE id = 1;
      `)
      const steps = await run()
      expect(STEPS.map((name) => [name, steps[name].status, problems(steps[name])])).toEqual(
        STEPS.map((name) => [name, "done", []])
      )
      expect(failedChecks(steps)).toEqual([])

      const [arg] = await graph("product", ["title", "options.values.value", "variants.title", "variants.sku", "variants.prices.amount", "variants.options.value", "variants.metadata"], { handle: "argentina-home-26" })
      expect(arg.title).toBe("Argentina Home 2026")
      const sizes = Object.fromEntries(arg.variants.map((v: any) => [v.title, [v.options[0].value, v.prices[0].amount]]))
      expect(sizes).toEqual({ S: ["S", 1700], XL: ["XL", 1500], XXL: ["XXL", 1500] })
      expect(arg.options[0].values.map((v: any) => v.value).sort()).toEqual(["S", "XL", "XXL"])
      const [boots] = await graph("product", ["status"], { handle: "predator-boots" })
      expect(boots.status).toBe("draft")
      const orders = await graph("order", ["display_id", "status"])
      expect(orders).toHaveLength(3)
      expect(orders.find((o) => o.display_id === 5002).status).toBe("completed")
      // The password set by the first sign-in survived the update.
      expect((await signIn("sita@example.com", "old-password")).status).toBe(200)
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
