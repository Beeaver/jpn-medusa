import {
  AuthenticatedMedusaRequest,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  listOwnerEmails,
  normalizeEmail,
  resolveStaffScope,
  StaffScope,
} from "./access"
import { findRule, OrderRecord, Rule } from "./rules"
import { installedTypeGraph, isFieldAllowed } from "./type-graph"

/** Matches nothing. An empty list could be read as "no filter". */
const NOTHING = ["none"]

const refuse = (message: string) =>
  new MedusaError(MedusaError.Types.FORBIDDEN, message)

/** The same answer for "not yours" and "does not exist". */
const notFound = (id: string) =>
  new MedusaError(MedusaError.Types.NOT_FOUND, `${id} was not found`)

/** Queries that return the sales channel of the order behind a record. */
const LIVE_ORDER = `join "order" o on o.id = x.order_id and o.deleted_at is null`
const CHANNEL_OF: Record<OrderRecord, string> = {
  order: `select o.sales_channel_id from "order" o where o.id = ? and o.deleted_at is null`,
  return: `select o.sales_channel_id from "return" x ${LIVE_ORDER} where x.id = ?`,
  claim: `select o.sales_channel_id from order_claim x ${LIVE_ORDER} where x.id = ?`,
  exchange: `select o.sales_channel_id from order_exchange x ${LIVE_ORDER} where x.id = ?`,
  order_change: `select o.sales_channel_id from order_change x ${LIVE_ORDER} where x.id = ?`,
  payment_collection: `select o.sales_channel_id from order_payment_collection x ${LIVE_ORDER}
    where x.payment_collection_id = ? and x.deleted_at is null`,
  payment: `select o.sales_channel_id from payment p
    join order_payment_collection x on x.payment_collection_id = p.payment_collection_id and x.deleted_at is null
    ${LIVE_ORDER} where p.id = ?`,
  fulfillment: `select o.sales_channel_id from (
      select order_id, fulfillment_id from order_fulfillment where deleted_at is null
      union all
      select r.order_id, rf.fulfillment_id from return_fulfillment rf
        join "return" r on r.id = rf.return_id where rf.deleted_at is null
    ) x ${LIVE_ORDER} where x.fulfillment_id = ?`,
  reservation: `select o.sales_channel_id from reservation_item ri
    join order_item x on x.item_id = ri.line_item_id
    ${LIVE_ORDER} where ri.id = ?`,
  team_order: `select o.sales_channel_id from team_order t
    join order_cart x on x.cart_id = t.cart_id and x.deleted_at is null
    ${LIVE_ORDER} where t.id = ? and t.deleted_at is null`,
}
const CHANNEL_OF_LINE_ITEM = `select o.sales_channel_id from order_item x ${LIVE_ORDER} where x.item_id = ?`

async function assertInChannels(
  container: MedusaContainer,
  sql: string,
  id: unknown,
  channelIds: string[]
) {
  if (typeof id !== "string") {
    throw notFound("The record")
  }
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { rows } = await pg.raw(sql, [id])
  if (
    !rows.length ||
    !rows.every((row: { sales_channel_id: string | null }) =>
      channelIds.includes(row.sales_channel_id ?? "")
    )
  ) {
    throw notFound(id)
  }
}

type Filters = Record<string, unknown>

/** Keeps what the caller asked for, within the values they may see. */
export function restrictFilter(
  filters: Filters,
  key: string,
  allowed: string[]
): void {
  const asked = filters[key]
  const values =
    asked === undefined
      ? allowed
      : (Array.isArray(asked) ? asked : [asked]).filter((v) =>
          allowed.includes(v)
        )
  filters[key] = values.length ? values : NOTHING
}

/**
 * Medusa's validators fill these request properties after this middleware has
 * run. Hooking the assignment applies the limit whatever the caller sent and
 * whichever validator handles the route.
 */
function onAssign<T extends object>(
  req: MedusaRequest,
  property: "filterableFields" | "queryConfig" | "validatedQuery",
  limit: (value: T) => void
) {
  let current: T | undefined
  Object.defineProperty(req, property, {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (value: T | undefined) => {
      if (value) {
        limit(value)
      }
      current = value
    },
  })
}

type QueryConfig = {
  fields?: string[]
  pagination?: { order?: Record<string, unknown> }
}

function limitFields(req: MedusaRequest, aboutOrder: boolean) {
  const graph = installedTypeGraph()
  onAssign<QueryConfig>(req, "queryConfig", (config) => {
    config.fields = config.fields?.filter((field) =>
      isFieldAllowed(graph, field, aboutOrder)
    )
    // Sorting by hidden data would reveal its order.
    let node: unknown = config.pagination?.order
    const path: string[] = []
    while (node && typeof node === "object") {
      const [key] = Object.keys(node)
      if (!key) {
        break
      }
      path.push(key)
      node = (node as Record<string, unknown>)[key]
    }
    if (path.length && !isFieldAllowed(graph, path.join("."), aboutOrder)) {
      delete config.pagination!.order
    }
  })
}

/** What the admin's search box finds for limited staff, orders aside. */
const SEARCHABLE = [
  "product",
  "product_variant",
  "product_category",
  "product_collection",
  "customer",
  "customer_group",
  "inventory_item",
  "promotion",
  "campaign",
  "price_list",
  "region",
  "tax_region",
  "return_reason",
  "sales_channel",
  "product_type",
  "product_tag",
  "stock_location",
  "shipping_profile",
]

/** Leaves orders out of Medusa's search and adds the visible ones back. */
function limitSearch(
  req: MedusaRequest,
  res: MedusaResponse,
  channelIds: string[]
) {
  let wantsOrders = true
  let onlyOrders = false
  let q: string | undefined

  onAssign<{ q?: string; entity?: string | string[] }>(
    req,
    "validatedQuery",
    (value) => {
      const asked = value.entity?.length ? [value.entity].flat() : undefined
      const others = (asked ?? SEARCHABLE).filter((e) => SEARCHABLE.includes(e))
      wantsOrders = !asked || asked.includes("order")
      onlyOrders = !others.length
      q = value.q
      // Medusa searches everything when the list is empty.
      value.entity = onlyOrders ? [SEARCHABLE[0]] : others
    }
  )

  const json = res.json.bind(res)
  res.json = ((body: { results?: unknown[] }) => {
    if (!Array.isArray(body?.results)) {
      return json(body)
    }
    const results = onlyOrders ? [] : body.results
    if (!wantsOrders) {
      return json({ results })
    }
    const { skip = 0, take = 20 } = req.queryConfig.pagination ?? {}
    req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["id", "display_id", "email"],
        filters: {
          is_draft_order: false,
          sales_channel_id: channelIds.length ? channelIds : NOTHING,
          ...(q ? { q: q.replace(/^#/, "") } : {}),
        } as Record<string, unknown>,
        pagination: { skip, take },
      })
      .then(({ data, metadata }) =>
        json({
          results: [
            {
              entity: "order",
              data,
              count: metadata?.count ?? data.length,
              offset: skip,
              limit: take,
            },
            ...results,
          ],
        })
      )
      .catch(() => {
        res.status(500)
        json({ type: "unknown_error", message: "Search failed" })
      })
    return res
  }) as typeof res.json
}

async function applyRule(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  rule: Rule,
  id: string | undefined,
  channelIds: string[]
) {
  const body = (req.body ?? {}) as Record<string, unknown>
  const check = (sql: string, value: unknown) =>
    assertInChannels(req.scope, sql, value, channelIds)

  limitFields(req, !!rule.aboutOrder)

  if (rule.record) {
    await check(CHANNEL_OF[rule.record], id)
  }

  // /orders/:id/fulfillments/:fulfillment_id/...
  const fulfillmentId = /\/fulfillments\/([^/]+)\/[^/]+\/?$/.exec(req.path)?.[1]
  if (rule.record === "order" && fulfillmentId) {
    await check(CHANNEL_OF.fulfillment, decodeURIComponent(fulfillmentId))
  }

  // Any order or channel a body names has to be one of theirs.
  if (rule.bodyOrder || body.order_id !== undefined) {
    await check(CHANNEL_OF.order, body.order_id)
  }
  if (
    body.sales_channel_id !== undefined &&
    !channelIds.includes(body.sales_channel_id as string)
  ) {
    throw refuse("You can only use your own channels")
  }

  if (rule.list === "by-channel") {
    onAssign<Filters>(req, "filterableFields", (filters) =>
      restrictFilter(filters, "sales_channel_id", channelIds)
    )
  }

  if (rule.list === "by-order") {
    const asked = [req.query.order_id ?? req.query["order_id[]"] ?? []]
      .flat(2)
      .flatMap((value) => String(value).split(","))
    if (!asked.length) {
      throw refuse("Open an order to see its returns, claims and exchanges")
    }
    for (const orderId of asked) {
      await check(CHANNEL_OF.order, orderId)
    }
    onAssign<Filters>(req, "filterableFields", (filters) =>
      restrictFilter(filters, "order_id", asked)
    )
  }

  switch (rule.special) {
    case "draft-order":
      // Without a channel Medusa would use the store's default one.
      if (body.sales_channel_id === undefined) {
        throw refuse("Choose one of your own channels for the order")
      }
      break
    case "reservation":
      await check(CHANNEL_OF_LINE_ITEM, body.line_item_id)
      break
    case "own-notifications":
      // The other kinds are messages to customers, with order details.
      onAssign<Filters>(req, "filterableFields", (filters) =>
        restrictFilter(filters, "channel", ["feed"])
      )
      break
    case "search":
      limitSearch(req, res, channelIds)
      break
  }
}

/** Somebody has to be left who can manage access. */
async function assertNotLastOwner(container: MedusaContainer, userId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [owners, { data: users }] = await Promise.all([
    listOwnerEmails(container),
    query.graph({ entity: "user", fields: ["email"], filters: { id: userId } }),
  ])
  if (
    owners.length === 1 &&
    users.some((user) => normalizeEmail(user.email) === owners[0])
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This is the only person with full access. Give someone else full access first."
    )
  }
}

export type StaffRequest = AuthenticatedMedusaRequest & {
  staffScope?: StaffScope
}

/**
 * Runs on every /admin request, after sign-in is checked and before anything
 * else. Owners and secret API keys pass; everyone else gets only what
 * `rules.ts` lists.
 */
export async function staffAccessGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const request = req as StaffRequest
  const path = `${req.baseUrl}${req.path}`.replace(/^\/admin/i, "")
  const auth = request.auth_context

  if (!auth?.actor_id) {
    // Only routes that are open to signed-out visitors get here. Access is
    // stored by email, so an invite is always accepted for the invited email.
    if (/^\/invites\/accept\/?$/i.test(path) && req.body) {
      delete (req.body as { email?: string }).email
    }
    return next()
  }
  if (auth.actor_type === "api-key") {
    return next()
  }

  const scope = await resolveStaffScope(req.scope, auth.actor_id)
  request.staffScope = scope

  if (scope.full) {
    const deleted =
      req.method === "DELETE" && /^\/users\/([^/]+)\/?$/i.exec(path)?.[1]
    if (deleted) {
      await assertNotLastOwner(req.scope, decodeURIComponent(deleted))
    }
    return next()
  }

  const match = findRule(req.method, path)
  if (!match) {
    throw refuse("Only staff with full access can do this")
  }
  await applyRule(request, res, match.rule, match.id, scope.channelIds)
  next()
}
