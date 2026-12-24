import type { AuthIdentityDTO, CustomerDTO } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { isDjangoHash } from "../../../modules/emailpass-legacy/django-password"
import { StepContext } from "../context"
import { SaleorAddress, SaleorCustomer } from "../source"
import { chunk, fingerprint } from "../transform"

const PROVIDER = "emailpass"
const BATCH = 200

/** Accounts Saleor would not let sign in come over as records without a login. */
const canSignIn = (c: SaleorCustomer) => c.isActive && c.isConfirmed

const usablePassword = (c: SaleorCustomer) =>
  isDjangoHash(c.password) ? c.password : undefined

export const addressFields = (a: SaleorAddress) => ({
  first_name: a.first_name || null,
  last_name: a.last_name || null,
  company: a.company || null,
  address_1: a.address_1 || null,
  address_2: a.address_2 || null,
  city: a.city || null,
  province: a.province || null,
  postal_code: a.postal_code || null,
  country_code: a.country_code || null,
  phone: a.phone || null,
})

function customerFields(c: SaleorCustomer) {
  return {
    email: c.email,
    first_name: c.firstName || null,
    last_name: c.lastName || null,
    has_account: canSignIn(c),
    metadata: { saleor_id: c.id, saleor_joined_at: c.joinedAt },
  }
}

function customerAddresses(c: SaleorCustomer) {
  return c.addresses.map((a) => ({
    ...addressFields(a),
    is_default_shipping: a.id === c.defaultShippingId,
    is_default_billing: a.id === c.defaultBillingId,
    metadata: { saleor_id: a.id },
  }))
}

const customerHash = (c: SaleorCustomer) =>
  fingerprint([customerFields(c), customerAddresses(c), c.password])

type Pair = { customer: SaleorCustomer; medusaId: string }

export async function importCustomers(ctx: StepContext): Promise<void> {
  const { report, source, store } = ctx
  await store.load("customer")
  report.total(await source.customerCount())

  const seen = new Set<string>()
  let withoutPassword = 0
  let noLogin = 0
  let after: string | null = null
  for (;;) {
    report.checkpoint()
    const page = await source.customers(after, BATCH)
    if (!page.length) {
      break
    }
    after = page[page.length - 1].id
    const batch = page.filter((c) => {
      if (seen.has(c.email)) {
        report.warn(
          "Another account has the same email in different capitals. The first one was imported.",
          `Saleor customer ${c.id}`
        )
        report.add("unchanged")
        return false
      }
      seen.add(c.email)
      return true
    })
    noLogin += batch.filter((c) => !canSignIn(c)).length
    withoutPassword += batch.filter((c) => canSignIn(c) && !usablePassword(c)).length
    await importBatch(ctx, batch)
  }
  if (noLogin) {
    report.warn(
      `${noLogin} accounts are switched off or never confirmed in Saleor. Their records came over without a sign-in.`
    )
  }
  if (withoutPassword) {
    report.warn(`${withoutPassword} accounts have no usable password and need a reset email.`)
  }
}

async function importBatch(ctx: StepContext, batch: SaleorCustomer[]): Promise<void> {
  const { container, report, store } = ctx
  const customers = container.resolve(Modules.CUSTOMER)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const entries = await store.load("customer")

  // Customers Medusa already has: from an interrupted run, or signed up on beta.
  const unknown = batch.filter((c) => !entries.has(c.id))
  const imported: { id: string; saleor_id: string }[] = unknown.length
    ? await pg("customer")
        .select("id", pg.raw("metadata->>'saleor_id' as saleor_id"))
        .whereRaw("metadata->>'saleor_id' = ANY(?)", [unknown.map((c) => c.id)])
        .whereNull("deleted_at")
    : []
  const signedUp = unknown.length
    ? await customers.listCustomers(
        { email: unknown.map((c) => c.email), has_account: true },
        { select: ["id", "email"], take: null as any }
      )
    : []

  const create: SaleorCustomer[] = []
  for (const c of batch) {
    const entry = entries.get(c.id)
    if (entry?.hash === customerHash(c)) {
      report.add("unchanged")
      continue
    }
    const medusaId =
      entry?.medusa_id ??
      imported.find((m) => m.saleor_id === c.id)?.id ??
      (canSignIn(c) ? signedUp.find((m) => m.email === c.email)?.id : undefined)
    if (!medusaId) {
      create.push(c)
      continue
    }
    try {
      await updateCustomer(ctx, medusaId, c)
      await syncLogins(ctx, [{ customer: c, medusaId }])
      await save(ctx, [{ customer: c, medusaId }])
      report.add("updated")
    } catch (error) {
      report.fail(error, `Saleor customer ${c.id}`)
    }
  }

  const createAll = async (items: SaleorCustomer[]) => {
    const created: CustomerDTO[] = await customers.createCustomers(
      items.map((c) => ({ ...customerFields(c), addresses: customerAddresses(c) })) as any
    )
    const pairs = items.map((c) => ({
      customer: c,
      medusaId: created.find((m) => m.metadata?.saleor_id === c.id)!.id,
    }))
    // Saved without a hash first: if the login fails, the next run finishes it.
    await store.save(
      "customer",
      pairs.map((p) => ({ saleor_id: p.customer.id, medusa_id: p.medusaId, hash: null }))
    )
    await syncLogins(ctx, pairs)
    await save(ctx, pairs)
    report.add("created", items.length)
  }

  for (const group of chunk(create, 50)) {
    report.checkpoint()
    try {
      await createAll(group)
    } catch {
      for (const c of group) {
        try {
          const entry = entries.get(c.id)
          if (entry) {
            const pair = { customer: c, medusaId: entry.medusa_id }
            await syncLogins(ctx, [pair])
            await save(ctx, [pair])
            report.add("created")
          } else {
            await createAll([c])
          }
        } catch (error) {
          report.fail(error, `Saleor customer ${c.id}`)
        }
      }
    }
  }
}

const save = (ctx: StepContext, pairs: Pair[]) =>
  ctx.store.save(
    "customer",
    pairs.map(({ customer, medusaId }) => ({
      saleor_id: customer.id,
      medusa_id: medusaId,
      hash: customerHash(customer),
      // To notice a password changed in Saleor after this run.
      data: { password: fingerprint(customer.password) },
    }))
  )

async function updateCustomer(
  ctx: StepContext,
  id: string,
  c: SaleorCustomer
): Promise<void> {
  const customers = ctx.container.resolve(Modules.CUSTOMER)
  const auth = ctx.container.resolve(Modules.AUTH)
  const current = await customers.retrieveCustomer(id, { relations: ["addresses"] })

  if (current.email !== c.email && current.has_account) {
    // The login is keyed by email, so it moves along with the new address.
    const [identity] = await auth.listProviderIdentities({
      provider: PROVIDER,
      entity_id: current.email,
    })
    if (identity) {
      await auth.updateProviderIdentities({ id: identity.id, entity_id: c.email } as any)
    }
  }
  await customers.updateCustomers(id, {
    ...customerFields(c),
    metadata: { ...current.metadata, ...customerFields(c).metadata },
  } as any)

  // Addresses from Saleor are replaced; ones added on Medusa stay.
  const own = current.addresses.filter((a) => !a.metadata?.saleor_id)
  const old = current.addresses.filter((a) => a.metadata?.saleor_id)
  if (old.length) {
    await customers.deleteCustomerAddresses(old.map((a) => a.id))
  }
  const addresses = customerAddresses(c).map((a) => ({
    ...a,
    customer_id: id,
    is_default_shipping: a.is_default_shipping && !own.some((o) => o.is_default_shipping),
    is_default_billing: a.is_default_billing && !own.some((o) => o.is_default_billing),
  }))
  if (addresses.length) {
    await customers.createCustomerAddresses(addresses as any)
  }
}

/** Gives customers their Saleor password. */
async function syncLogins(
  ctx: StepContext,
  pairs: Pair[]
): Promise<void> {
  const { container, report, store } = ctx
  const auth = container.resolve(Modules.AUTH)
  const entries = await store.load("customer")
  const active = pairs.filter((p) => canSignIn(p.customer))
  if (!active.length) {
    return
  }
  const existing = await auth.listAuthIdentities(
    {
      provider_identities: {
        provider: PROVIDER,
        entity_id: active.map((p) => p.customer.email),
      },
    } as any,
    { relations: ["provider_identities"], take: null as any }
  )
  const login = (identity: AuthIdentityDTO) =>
    identity.provider_identities!.find((p) => p.provider === PROVIDER)!
  const byEmail = new Map(existing.map((i) => [login(i).entity_id, i]))

  const create = active.filter((p) => !byEmail.has(p.customer.email))
  if (create.length) {
    await auth.createAuthIdentities(
      create.map(({ customer, medusaId }) => ({
        provider_identities: [
          {
            provider: PROVIDER,
            entity_id: customer.email,
            // Without a password the customer can still ask for a reset.
            provider_metadata: usablePassword(customer)
              ? { password: usablePassword(customer) }
              : {},
          },
        ],
        app_metadata: { customer_id: medusaId },
      }))
    )
  }

  for (const { customer, medusaId } of active) {
    const identity = byEmail.get(customer.email)
    if (!identity) {
      continue
    }
    if (identity.app_metadata?.user_id) {
      report.warn(
        "This email signs in to the admin, so its login was left alone.",
        `Saleor customer ${customer.id}`
      )
      continue
    }
    // An account made on beta never proved it owns the email, so the Saleor
    // password replaces its own. After that, a password the customer sets in
    // Medusa stays, unless they change it in Saleor again.
    const known = entries.get(customer.id)?.data?.password
    if (known !== fingerprint(customer.password)) {
      const provider = login(identity)
      await auth.updateProviderIdentities({
        id: provider.id,
        provider_metadata: {
          password: usablePassword(customer) ?? null,
          password_updated_at: new Date().toISOString(),
        },
      } as any)
    }
    if (identity.app_metadata?.customer_id !== medusaId) {
      await auth.updateAuthIdentities({
        id: identity.id,
        app_metadata: { ...identity.app_metadata, customer_id: medusaId },
      })
    }
  }
}
