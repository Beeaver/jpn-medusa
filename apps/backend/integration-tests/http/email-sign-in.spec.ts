import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { pbkdf2Sync } from "crypto"
import rememberAddress from "../../src/subscribers/remember-address"

jest.setTimeout(120_000)

const EMAIL = "sita@example.com"
const ADDRESS = {
  first_name: "Sita",
  last_name: "Rai",
  phone: "9800000000",
  address_1: "Lakeside 6",
  city: "Pokhara",
  province: "Kaski",
  country_code: "np",
}

medusaIntegrationTestRunner({
  env: {
    JWT_SECRET: "test",
    COOKIE_SECRET: "test",
    STOREFRONT_URL: "https://shop.test",
  },
  testSuite: ({ api, getContainer }) => {
    describe("signing in by email", () => {
      let container: any
      let pg: any
      let key: any
      let sent: jest.SpyInstance

      const post = (path: string, body: object, headers = {}) =>
        api
          .post(path, body, { headers: { ...key, ...headers } })
          .catch((e: any) => e.response ?? Promise.reject(e))
      const me = (token: string, path = "/store/customers/me") =>
        api
          .get(path, { headers: { ...key, authorization: `Bearer ${token}` } })
          .catch((e: any) => e.response ?? Promise.reject(e))
      const password = (route: string, email: string, value: string) =>
        post(`/auth/customer/emailpass${route}`, { email, password: value })

      const verify = (body: object) => post("/store/sign-in-code/verify", body)

      /** Asks for an email and reads the code and link out of it. */
      const ask = async (email = EMAIL, next?: string) => {
        const { status, data } = await post("/store/sign-in-code", {
          email,
          channel: "main",
          next,
        })
        expect(status).toBe(200)
        const { to, content } = sent.mock.calls.at(-1)[0]
        const link = new URL(content.text.match(/https:\S+/)[0])
        return {
          to,
          link,
          request_id: data.request_id as string,
          code: content.text.match(/\b\d{6}\b/)[0] as string,
          token: link.searchParams.get("token")!,
        }
      }
      const signIn = async (email = EMAIL): Promise<string> => {
        const { request_id, code } = await ask(email)
        const { status, data } = await verify({ request_id, code })
        expect(status).toBe(200)
        return data.token
      }

      /** Requests made earlier, straight into the table. */
      const addRequests = (email: string, count: number, minutesAgo: number) =>
        pg("email_sign_in_request").insert(
          Array.from({ length: count }, (_, i) => ({
            id: `signin_${email}_${minutesAgo}_${i}`,
            email,
            code_hash: "x",
            link_hash: "x",
            next: "/account",
            expires_at: new Date(),
            created_at: new Date(Date.now() - minutesAgo * 60_000),
          }))
        )

      const placeOrder = async (address: object, customer?: string) => {
        const customers = container.resolve(Modules.CUSTOMER)
        const guest = customer
          ? { id: customer }
          : await customers.createCustomers({ email: EMAIL })
        return await container.resolve(Modules.ORDER).createOrders({
          customer_id: guest.id,
          email: "Sita@Example.com",
          currency_code: "npr",
          shipping_address: address,
          items: [{ title: "Home jersey", quantity: 1, unit_price: 1000 }],
        })
      }

      beforeEach(async () => {
        container = getContainer()
        pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
        const keys = container.resolve(Modules.API_KEY)
        const channel = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Main" })
        const apiKey = await keys.createApiKeys({
          title: "Store",
          type: "publishable",
          created_by: "test",
        })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.API_KEY]: { publishable_key_id: apiKey.id },
          [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id },
        })
        key = { "x-publishable-api-key": apiKey.token }
        sent = jest
          .spyOn(container.resolve(Modules.NOTIFICATION), "createNotifications")
          .mockResolvedValue({} as any)
      })
      afterEach(() => sent.mockRestore())

      it("signs in with the link, once", async () => {
        const { to, link, token } = await ask(" Sita@Example.com ", "/checkout")
        expect(to).toBe(EMAIL)
        expect(link.origin + link.pathname).toBe("https://shop.test/main/sign-in")

        const { status, data } = await verify({ token })
        expect(status).toBe(200)
        expect(data.next).toBe("/checkout")
        expect((await me(data.token)).data.customer.email).toBe(EMAIL)

        expect((await verify({ token })).status).toBe(400)
      })

      it("the code stops working when the link was used", async () => {
        const { request_id, code, token } = await ask()
        await verify({ token })
        expect((await verify({ request_id, code })).status).toBe(400)
      })

      it("refuses an altered link", async () => {
        const { token } = await ask()
        expect((await verify({ token: `${token}x` })).status).toBe(400)
        expect((await verify({ token: "signin_none.x" })).status).toBe(400)
      })

      it("refuses the right code after five wrong ones, not the link", async () => {
        const { request_id, code, token } = await ask()
        const wrong = code === "000000" ? "000001" : "000000"
        // All at once: parallel guesses must not get extra tries.
        const guesses = await Promise.all(
          Array.from({ length: 8 }, () => verify({ request_id, code: wrong }))
        )
        expect(guesses.every((g) => g.status === 400)).toBe(true)
        expect((await verify({ request_id, code })).status).toBe(400)
        const [{ attempts }] = await pg("email_sign_in_request").where({
          id: request_id,
        })
        expect(attempts).toBe(5)
        expect((await verify({ token })).status).toBe(200)
      })

      it("lets a code be used once, even by parallel requests", async () => {
        const { request_id, code } = await ask()
        const results = await Promise.all(
          [1, 2, 3].map(() => verify({ request_id, code }))
        )
        expect(results.filter((r) => r.status === 200)).toHaveLength(1)
      })

      it("refuses an expired code and link", async () => {
        const { request_id, code, token } = await ask()
        await pg("email_sign_in_request")
          .where({ id: request_id })
          .update({ expires_at: new Date(Date.now() - 1000) })
        expect((await verify({ request_id, code })).status).toBe(400)
        expect((await verify({ token })).status).toBe(400)
      })

      it("limits emails per address and in total", async () => {
        const status = async (email: string) =>
          (await post("/store/sign-in-code", { email, channel: "main" })).status

        await addRequests("hour@example.com", 5, 30)
        expect(await status("hour@example.com")).toBe(200)
        await pg("email_sign_in_request")
          .where({ email: "hour@example.com" })
          .update({ created_at: new Date(Date.now() - 60_000) })
        expect(await status("hour@example.com")).toBe(400)

        await addRequests("day@example.com", 15, 120)
        expect(await status("day@example.com")).toBe(400)

        // Two at once must not both get through.
        const both = await Promise.all([status(EMAIL), status(EMAIL)])
        expect(both.sort()).toEqual([200, 400])

        await addRequests("many@example.com", 300, 10)
        expect(await status("someone@example.com")).toBe(400)
      })

      it("forgets a request whose email could not be sent", async () => {
        sent.mockRejectedValueOnce(new Error("mail server down"))
        const body = { email: EMAIL, channel: "main" }
        expect((await post("/store/sign-in-code", body)).status).toBe(500)
        expect((await post("/store/sign-in-code", body)).status).toBe(200)
      })

      it("opens the account of an imported Saleor customer and keeps the password", async () => {
        const hash = pbkdf2Sync("old-secret", "salt", 1000, 32, "sha256")
        const customer = await container
          .resolve(Modules.CUSTOMER)
          .createCustomers({
            email: EMAIL,
            has_account: true,
            first_name: "Sita",
            metadata: { saleor_id: 7 },
          })
        await container.resolve(Modules.AUTH).createAuthIdentities({
          app_metadata: { customer_id: customer.id },
          provider_identities: [
            {
              provider: "emailpass",
              entity_id: EMAIL,
              provider_metadata: {
                password: `pbkdf2_sha256$1000$salt$${hash.toString("base64")}`,
              },
            },
          ],
        })

        expect((await me(await signIn())).data.customer.id).toBe(customer.id)
        expect((await password("", EMAIL, "old-secret")).status).toBe(200)
      })

      it("ends a password and session that never proved the email", async () => {
        const { data } = await password("/register", EMAIL, "squatter")
        await post(
          "/store/customers",
          { email: EMAIL },
          { authorization: `Bearer ${data.token}` }
        )
        const squatter = (await password("", EMAIL, "squatter")).data.token
        expect((await me(squatter)).status).toBe(200)

        // Token times are in whole seconds.
        await new Promise((resolve) => setTimeout(resolve, 1100))
        const owner = await signIn()
        expect((await me(owner)).status).toBe(200)
        expect((await password("", EMAIL, "squatter")).status).toBe(401)
        expect((await me(squatter)).status).toBe(401)
      })

      it("brings guest orders and their address into the account", async () => {
        const order = await placeOrder(ADDRESS)
        const token = await signIn()

        const { orders } = (await me(token, "/store/orders")).data
        expect(orders.map((o: any) => o.id)).toEqual([order.id])
        const { customer } = (await me(token)).data
        expect(customer).toMatchObject({ first_name: "Sita", phone: "9800000000" })
        expect(customer.addresses).toEqual([
          expect.objectContaining({ ...ADDRESS, is_default_shipping: true }),
        ])
      })

      it("leaves another account's orders alone", async () => {
        const other = await container.resolve(Modules.CUSTOMER).createCustomers({
          email: "other@example.com",
          has_account: true,
        })
        await placeOrder(ADDRESS, other.id)
        const token = await signIn()
        expect((await me(token, "/store/orders")).data.orders).toEqual([])
      })

      it("remembers the address of a first order, and only that one", async () => {
        const token = await signIn()
        const { id } = (await me(token)).data.customer
        const place = async (address: object) => {
          const order = await placeOrder(address, id)
          await rememberAddress({
            event: { name: "order.placed", data: { id: order.id }, metadata: {} as any },
            container,
            pluginOptions: {},
          } as any)
          return (await me(token)).data.customer.addresses.map(
            (a: any) => a.address_1
          )
        }
        // A pickup has no street to remember.
        expect(await place({ ...ADDRESS, address_1: "" })).toEqual([])
        expect(await place(ADDRESS)).toEqual(["Lakeside 6"])
        expect(await place({ ...ADDRESS, address_1: "Newroad" })).toEqual([
          "Lakeside 6",
        ])
      })
    })
  },
})
