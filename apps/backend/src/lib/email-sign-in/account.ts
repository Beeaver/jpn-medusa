import type {
  AuthIdentityDTO,
  CustomerDTO,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { generateJwtTokenForAuthIdentity } from "@medusajs/medusa/api/auth/utils/generate-jwt-token"
import { createCustomersWorkflow } from "@medusajs/medusa/core-flows"
import { SIGNED_IN_DAYS } from "./rules"

/**
 * Signs in whoever proved they own `email`. They get the account that email
 * already has, or a new one.
 *
 * The login is the "emailpass" identity that Medusa and the Saleor import use,
 * with or without a password, so an account can be opened both ways.
 */
export async function signInByEmail(
  container: MedusaContainer,
  email: string
): Promise<string> {
  const { http } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
    .projectConfig
  const identity = await findOrCreateIdentity(container, email)
  const customer = await findOrCreateCustomer(container, email, identity)
  await trustIdentity(container, identity, customer)
  await claimGuestOrders(container, email, customer.id)
  await rememberAddress(container, customer.id)

  return await generateJwtTokenForAuthIdentity(
    {
      authIdentity: {
        ...identity,
        app_metadata: { ...identity.app_metadata, customer_id: customer.id },
      },
      actorType: "customer",
      authProvider: "emailpass",
      container,
    },
    {
      secret: http.jwtSecret!,
      expiresIn: `${SIGNED_IN_DAYS}d`,
      options: http.jwtOptions,
    }
  )
}

const emailLogin = (identity: AuthIdentityDTO) =>
  identity.provider_identities!.find((p) => p.provider === "emailpass")!

async function findOrCreateIdentity(
  container: MedusaContainer,
  email: string
): Promise<AuthIdentityDTO> {
  const auth = container.resolve(Modules.AUTH)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  // Medusa keeps the capitals an email was registered with.
  const [login] = await pg("provider_identity")
    .select("auth_identity_id")
    .where({ provider: "emailpass" })
    .whereRaw("lower(entity_id) = ?", [email])
    .whereNull("deleted_at")
    .orderByRaw("(entity_id = ?) desc, created_at", [email])
    .limit(1)

  if (login) {
    return await auth.retrieveAuthIdentity(login.auth_identity_id, {
      relations: ["provider_identities"],
    })
  }
  return await auth.createAuthIdentities({
    provider_identities: [
      { provider: "emailpass", entity_id: email, provider_metadata: {} },
    ],
  })
}

async function findOrCreateCustomer(
  container: MedusaContainer,
  email: string,
  identity: AuthIdentityDTO
): Promise<CustomerDTO> {
  const customers = container.resolve(Modules.CUSTOMER)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)

  const linkedId = identity.app_metadata?.customer_id as string | undefined
  if (linkedId) {
    const [linked] = await customers.listCustomers({ id: linkedId })
    if (linked) {
      return linked
    }
  }

  // Records with this email: at most one account, and any guest checkouts.
  const records: { id: string; has_account: boolean }[] = await pg("customer")
    .select("id", "has_account")
    .whereRaw("lower(email) = ?", [email])
    .whereNull("deleted_at")
    .orderBy("created_at", "desc")
  const account = records.find((r) => r.has_account)

  let customer: CustomerDTO
  if (account) {
    customer = await customers.retrieveCustomer(account.id)
  } else {
    const guest = records[0]
      ? await customers.retrieveCustomer(records[0].id)
      : undefined
    const { result } = await createCustomersWorkflow(container).run({
      input: {
        customersData: [
          {
            email,
            first_name: guest?.first_name ?? undefined,
            last_name: guest?.last_name ?? undefined,
            phone: guest?.phone ?? undefined,
            has_account: true,
          },
        ],
      },
    })
    customer = result[0]
  }

  await container.resolve(Modules.AUTH).updateAuthIdentities({
    id: identity.id,
    app_metadata: { ...identity.app_metadata, customer_id: customer.id },
  })
  return customer
}

/**
 * Anyone can register a password for an email they don't own. So the first
 * time an email is proven, a password that was set without proof stops
 * working. Passwords from Saleor stay (their emails were confirmed), and so
 * do those of admin users.
 */
async function trustIdentity(
  container: MedusaContainer,
  identity: AuthIdentityDTO,
  customer: CustomerDTO
): Promise<void> {
  const login = emailLogin(identity)
  if (login.provider_metadata?.email_verified_at) {
    return
  }
  const now = new Date().toISOString()
  const isUnproven =
    !!login.provider_metadata?.password &&
    !customer.metadata?.saleor_id &&
    !identity.app_metadata?.user_id

  await container.resolve(Modules.AUTH).updateProviderIdentities({
    id: login.id!,
    provider_metadata: {
      ...login.provider_metadata,
      email_verified_at: now,
      ...(isUnproven ? { password: null, password_updated_at: now } : {}),
    },
  })
}

/** Orders placed with this email without signing in join the account. */
async function claimGuestOrders(
  container: MedusaContainer,
  email: string,
  customerId: string
): Promise<void> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  await pg("order")
    .whereRaw("lower(email) = ?", [email])
    .whereNull("deleted_at")
    .where((order) =>
      order
        .whereNull("customer_id")
        .orWhereIn(
          "customer_id",
          pg("customer").select("id").where({ has_account: false })
        )
    )
    .update({ customer_id: customerId, updated_at: new Date() })
}

/**
 * Saves the address of the customer's latest order when they have none, so
 * the next checkout is filled in. Saved addresses are never changed.
 */
export async function rememberAddress(
  container: MedusaContainer,
  customerId: string
): Promise<void> {
  const customers = container.resolve(Modules.CUSTOMER)
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const saved = await customers.listCustomerAddresses(
    { customer_id: customerId },
    { take: 1 }
  )
  if (saved.length) {
    return
  }

  const [address] = await pg("order as o")
    .join("order_address as a", "a.id", "o.shipping_address_id")
    .select(
      "a.first_name",
      "a.last_name",
      "a.phone",
      "a.address_1",
      "a.address_2",
      "a.city",
      "a.province",
      "a.postal_code",
      "a.country_code"
    )
    .where("o.customer_id", customerId)
    .whereNull("o.deleted_at")
    // Pickup orders have no street.
    .whereRaw("coalesce(a.address_1, '') <> ''")
    .orderBy("o.created_at", "desc")
    .limit(1)
  if (address) {
    await customers.createCustomerAddresses({
      ...address,
      customer_id: customerId,
      is_default_shipping: true,
      is_default_billing: true,
    })
    // An account opened by email has no name yet.
    const customer = await customers.retrieveCustomer(customerId)
    if (!customer.first_name && !customer.last_name) {
      await customers.updateCustomers(customerId, {
        first_name: address.first_name,
        last_name: address.last_name,
        phone: customer.phone ?? address.phone,
      })
    }
  }
}
