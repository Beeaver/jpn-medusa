import { randomBytes } from "crypto"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  getVariantAvailability,
  MathBN,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  beginOrderEditOrderWorkflow,
  cancelBeginOrderEditWorkflow,
  confirmOrderEditRequestWorkflow,
  getOrderDetailWorkflow,
  orderEditAddNewItemWorkflow,
  orderEditUpdateItemQuantityWorkflow,
  updateOrderChangeWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  checkPlayers,
  countFilled,
  countJerseys,
  countSizes,
  invalid,
  isListLocked,
  JerseyRole,
  LINK_DAYS,
  PRODUCTION_STATUSES,
  TeamJersey,
  TeamPlayer,
  TeamStatus,
} from "./rules"
import { asTeamOrder, TeamOrderRecord, teamOrders } from "./store"

/**
 * approved: locked
 * changes, message: the shop's turn, the customer sent the design back or wrote
 * waiting: the customer's turn
 */
export type DesignState = "approved" | "changes" | "message" | "waiting"

/** Team orders with the order that was made from their cart. */
export const PLACED = `
  from team_order t
  join order_cart oc on oc.cart_id = t.cart_id and oc.deleted_at is null
  join "order" o on o.id = oc.order_id and o.deleted_at is null
  left join order_address a on a.id = o.shipping_address_id
  where t.deleted_at is null`

export type TeamOrderRow = {
  id: string
  team_name: string
  status: TeamStatus
  canceled: boolean
  created_at: string
  order_id: string
  display_id: number
  email: string | null
  customer: string
  sales_channel_id: string | null
  /** Jerseys ordered, and how many of them have their details. */
  quantity: number
  filled: number
  goalkeepers: number
  /** Where the design stands. Null while nothing was said or sent. */
  design: DesignState | null
}

export type TeamOrderList = {
  team_orders: TeamOrderRow[]
  count: number
  counts: Partial<Record<TeamStatus, number>>
}

export type TeamOrderListQuery = {
  q?: string
  status?: TeamStatus
  order_id?: string
  /** Undefined for everything. */
  channel_ids?: string[]
  limit: number
  offset: number
}

export async function listTeamOrders(
  container: MedusaContainer,
  { q = "", status, order_id, channel_ids, limit, offset }: TeamOrderListQuery
): Promise<TeamOrderList> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const bindings = {
    words: q
      .replace(/#/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`),
    order: order_id ?? null,
    channels: channel_ids ?? null,
    status: status ?? null,
    limit,
    offset,
  }
  const matching = `${PLACED}
    and concat_ws(' ', t.team_name, o.display_id, o.email, a.first_name, a.last_name, a.phone) ilike all(:words)
    and (:order::text is null or o.id = :order)
    and (:channels::text[] is null or o.sales_channel_id = any(:channels))`

  const [rows, totals] = await Promise.all([
    pg.raw(
      `select t.*, o.id as order_id, o.display_id, o.email, o.sales_channel_id,
         o.created_at as ordered_at, o.canceled_at is not null as canceled,
         concat_ws(' ', a.first_name, a.last_name) as customer,
         (select e.author || ':' || e.kind from team_order_entry e
          where e.team_order_id = t.id and e.deleted_at is null
          order by e.created_at desc, e.id desc limit 1) as last_entry
       ${matching} and (:status::text is null or t.status = :status)
       order by o.created_at desc, t.id limit :limit offset :offset`,
      bindings
    ),
    pg.raw(
      `select t.status, count(*)::int as count ${matching} group by t.status`,
      bindings
    ),
  ])
  const counts: TeamOrderList["counts"] = Object.fromEntries(
    totals.rows.map((r: { status: TeamStatus; count: number }) => [
      r.status,
      r.count,
    ])
  )
  return {
    team_orders: rows.rows.map((row: any) => {
      const jerseys: TeamJersey[] = row.jerseys
      return {
        id: row.id,
        team_name: row.team_name,
        status: row.status,
        canceled: row.canceled,
        created_at: row.ordered_at,
        order_id: row.order_id,
        display_id: row.display_id,
        email: row.email,
        customer: row.customer,
        sales_channel_id: row.sales_channel_id,
        quantity: countJerseys(jerseys),
        filled: countFilled(row.players),
        goalkeepers: countJerseys(
          jerseys.filter((j) => j.role === "goalkeeper")
        ),
        design:
          row.approved_version !== null
            ? "approved"
            : row.last_entry?.startsWith("customer:")
            ? row.last_entry === "customer:changes"
              ? "changes"
              : "message"
            : row.last_entry && "waiting",
      }
    }),
    count: status
      ? counts[status] ?? 0
      : Object.values(counts).reduce((sum, n) => sum + n, 0),
    counts,
  }
}

export type PlacedOrder = {
  id: string
  display_id: number
  canceled: boolean
  sales_channel_id: string | null
  customer_id: string | null
  email: string | null
}

export const gone = (message = "This team order was not found") =>
  new MedusaError(MedusaError.Types.NOT_FOUND, message)

export async function getPlaced(
  container: MedusaContainer,
  filter: { id: string } | { link_token: string }
): Promise<{ teamOrder: TeamOrderRecord; order: PlacedOrder }> {
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const [row] = await teamOrders(container).listTeamOrders(filter, { take: 1 })
  if (!row) {
    throw gone()
  }
  const { rows } = await pg.raw(
    `select o.id, o.display_id, o.sales_channel_id, o.customer_id, o.email, o.canceled_at is not null as canceled
     ${PLACED} and t.id = ?`,
    [row.id]
  )
  if (!rows.length) {
    throw gone()
  }
  return { teamOrder: asTeamOrder(row), order: rows[0] }
}

export type TeamSize = { variant_id: string; title: string }

/** Every size of the jerseys, in the shop's order. */
export async function loadSizes(
  container: MedusaContainer,
  jerseys: TeamJersey[]
): Promise<Map<string, TeamSize[]>> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "title", "product_id", "variant_rank"],
    filters: { product_id: jerseys.map((j) => j.product_id) },
  })
  const sizes = new Map<string, TeamSize[]>(
    jerseys.map((j) => [j.product_id, []])
  )
  ;[...data]
    .sort((a, b) => (a.variant_rank ?? 0) - (b.variant_rank ?? 0))
    .forEach((v) =>
      sizes.get(v.product_id!)?.push({ variant_id: v.id, title: v.title })
    )
  return sizes
}

export const withSizes = (jerseys: TeamJersey[], sizes: Map<string, TeamSize[]>) =>
  jerseys.map((jersey) => ({
    ...jersey,
    sizes: sizes.get(jersey.product_id) ?? [],
  }))

/** One change to a team order at a time, on whichever server it arrives. */
export const locked = <T>(
  container: MedusaContainer,
  id: string,
  work: () => Promise<T>
) =>
  container
    .resolve(Modules.LOCKING)
    .execute(`team-order:${id}`, work, { timeout: 10 })

type Changes = Partial<
  Pick<
    TeamOrderRecord,
    | "status"
    | "sizes_on_order"
    | "players"
    | "link_token"
    | "link_expires_at"
    | "revision"
    | "approved_version"
  >
>

export const save = (
  container: MedusaContainer,
  id: string,
  { players, ...changes }: Changes
) =>
  teamOrders(container).updateTeamOrders({
    id,
    ...changes,
    // Medusa types JSON columns as objects, though they hold any JSON.
    ...(players ? { players: players as unknown as Record<string, unknown> } : {}),
  })

function assertEditable(teamOrder: TeamOrderRecord, order: PlacedOrder) {
  if (order.canceled) {
    throw invalid("This order was cancelled")
  }
  if (teamOrder.status === "done") {
    throw invalid("These jerseys are done, so the list can't change any more")
  }
}

async function savePlayers(
  container: MedusaContainer,
  { teamOrder, order }: Awaited<ReturnType<typeof getPlaced>>,
  input: { revision: number; players: TeamPlayer[] },
  submit: boolean
) {
  assertEditable(teamOrder, order)
  if (isListLocked(teamOrder)) {
    throw invalid(
      "The design is approved, so this list can't change any more. The shop can reopen the design."
    )
  }
  if (input.revision !== teamOrder.revision) {
    throw new MedusaError(
      // Medusa replaces the message of a CONFLICT with its own.
      MedusaError.Types.NOT_ALLOWED,
      "Someone else changed this list. Reload the page to see their changes, then make yours again."
    )
  }
  const sizes = await loadSizes(container, teamOrder.jerseys)
  checkPlayers(
    input.players,
    teamOrder.jerseys,
    new Map(
      [...sizes].map(([id, list]) => [id, new Set(list.map((s) => s.variant_id))])
    ),
    submit || teamOrder.sizes_on_order
  )

  if (teamOrder.sizes_on_order) {
    const [before, after] = [teamOrder.players, input.players].map(countSizes)
    if (
      before.size !== after.size ||
      [...before].some(([id, { quantity }]) => after.get(id)?.quantity !== quantity)
    ) {
      throw invalid(
        "The sizes are already on the order. Change them by editing the order; names and numbers can change here."
      )
    }
  }
  await save(container, teamOrder.id, {
    players: input.players,
    revision: teamOrder.revision + 1,
    ...(teamOrder.sizes_on_order
      ? {}
      : { status: submit ? "submitted" : "collecting" }),
  })
}

// The shop

export type TeamOrderDetail = Pick<
  TeamOrderRecord,
  "id" | "team_name" | "status" | "sizes_on_order" | "players" | "revision"
> & {
  jerseys: (TeamJersey & { sizes: TeamSize[] })[]
  link: { url: string; expires_at: string } | null
  order: {
    id: string
    display_id: number
    email: string | null
    customer: string
    phone: string | null
    channel: string | null
    created_at: string
    total: number
    currency_code: string
    payment_status: string
    canceled: boolean
  }
}

const linkUrl = (token: string) =>
  `${(process.env.STOREFRONT_URL ?? "").replace(/\/$/, "")}/team/${token}`

export async function getTeamOrder(
  container: MedusaContainer,
  id: string
): Promise<TeamOrderDetail> {
  const { teamOrder, order } = await getPlaced(container, { id })
  const [sizes, { result: detail }] = await Promise.all([
    loadSizes(container, teamOrder.jerseys),
    getOrderDetailWorkflow(container).run({
      input: {
        order_id: order.id,
        fields: [
          "id",
          "email",
          "total",
          "currency_code",
          "created_at",
          "shipping_address.*",
          "sales_channel.name",
        ],
      },
    }),
  ])
  const { shipping_address: address } = detail
  const expires = teamOrder.link_expires_at
  return {
    id: teamOrder.id,
    team_name: teamOrder.team_name,
    status: teamOrder.status,
    sizes_on_order: teamOrder.sizes_on_order,
    players: teamOrder.players,
    revision: teamOrder.revision,
    jerseys: withSizes(teamOrder.jerseys, sizes),
    link:
      teamOrder.link_token && expires && expires > new Date()
        ? {
            url: linkUrl(teamOrder.link_token),
            expires_at: expires.toISOString(),
          }
        : null,
    order: {
      id: order.id,
      display_id: order.display_id,
      email: detail.email ?? null,
      customer: [address?.first_name, address?.last_name]
        .filter(Boolean)
        .join(" "),
      phone: address?.phone ?? null,
      channel:
        (detail as { sales_channel?: { name: string } }).sales_channel?.name ??
        null,
      created_at: String(detail.created_at),
      total: Number(detail.total),
      currency_code: detail.currency_code,
      payment_status: detail.payment_status,
      canceled: order.canceled,
    },
  }
}

/** Staff can fill in the list too, for example from a phone call. */
export const saveTeamOrderPlayers = (
  container: MedusaContainer,
  id: string,
  input: { revision: number; players: TeamPlayer[] }
) =>
  locked(container, id, async () => {
    const placed = await getPlaced(container, { id })
    const isFull =
      countFilled(input.players) === countJerseys(placed.teamOrder.jerseys) &&
      countJerseys(input.players) === countJerseys(placed.teamOrder.jerseys)
    await savePlayers(container, placed, input, isFull)
  })

/** Makes a new link. An earlier one stops working. */
export const createTeamLink = (container: MedusaContainer, id: string) =>
  locked(container, id, async () => {
    const { teamOrder, order } = await getPlaced(container, { id })
    assertEditable(teamOrder, order)
    if (teamOrder.sizes_on_order) {
      throw invalid("The details are already confirmed, so no link is needed")
    }
    await save(container, id, {
      link_token: randomBytes(32).toString("base64url"),
      link_expires_at: new Date(Date.now() + LINK_DAYS * 24 * 60 * 60 * 1000),
    })
  })

export const removeTeamLink = (container: MedusaContainer, id: string) =>
  locked(container, id, async () => {
    await getPlaced(container, { id })
    await save(container, id, { link_token: null, link_expires_at: null })
  })

export const setTeamOrderStatus = (
  container: MedusaContainer,
  id: string,
  status: (typeof PRODUCTION_STATUSES)[number]
) =>
  locked(container, id, async () => {
    const { teamOrder, order } = await getPlaced(container, { id })
    if (order.canceled) {
      throw invalid("This order was cancelled")
    }
    if (!teamOrder.sizes_on_order) {
      throw invalid("Confirm the team's details first")
    }
    await save(container, id, { status })
  })

/** Sizes the channel's stock can't cover, in words. */
async function findShortages(
  container: MedusaContainer,
  order: PlacedOrder,
  teamOrder: TeamOrderRecord,
  sizes: Map<string, TeamSize[]>
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const needed = countSizes(teamOrder.players)
  const ids = [...needed.keys()]
  const [{ data: variants }, availability] = await Promise.all([
    query.graph({
      entity: "product_variant",
      fields: ["id", "manage_inventory", "allow_backorder"],
      filters: { id: ids },
    }),
    order.sales_channel_id
      ? getVariantAvailability(query, {
          variant_ids: ids,
          sales_channel_id: order.sales_channel_id,
        })
      : {},
  ])
  return variants.flatMap(({ id, manage_inventory, allow_backorder }) => {
    const { product_id, quantity } = needed.get(id)!
    const left = Math.max(
      0,
      (availability as Record<string, { availability: number | null }>)[id]
        ?.availability ?? 0
    )
    if (!manage_inventory || allow_backorder || left >= quantity) {
      return []
    }
    const title = teamOrder.jerseys.find((j) => j.product_id === product_id)?.title
    const size = sizes.get(product_id)?.find((s) => s.variant_id === id)?.title
    return [`${title}, ${size}: ${quantity} needed, ${left} in stock`]
  })
}

/**
 * Accepts the team's details. The order so far holds jerseys without sizes,
 * so an order edit puts the sizes in their place at the price that was paid.
 * Medusa then sets the stock aside, as for any other order.
 */
export const confirmTeamOrder = (
  container: MedusaContainer,
  id: string,
  { allow_backorder }: { allow_backorder: boolean }
) =>
  locked(container, id, async () => {
    const { teamOrder, order } = await getPlaced(container, { id })
    assertEditable(teamOrder, order)
    if (teamOrder.sizes_on_order) {
      throw invalid("The sizes are already on the order")
    }
    const sizes = await loadSizes(container, teamOrder.jerseys)
    checkPlayers(
      teamOrder.players,
      teamOrder.jerseys,
      new Map(
        [...sizes].map(([pid, list]) => [pid, new Set(list.map((s) => s.variant_id))])
      ),
      true
    )
    if (!allow_backorder) {
      const short = await findShortages(container, order, teamOrder, sizes)
      if (short.length) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `Not enough stock. ${short.join(". ")}.`
        )
      }
    }

    await putSizesOnOrder(container, order.id, teamOrder, allow_backorder)
    await save(container, id, {
      status: "ready",
      sizes_on_order: true,
      link_token: null,
      link_expires_at: null,
    })
  })

async function putSizesOnOrder(
  container: MedusaContainer,
  orderId: string,
  teamOrder: TeamOrderRecord,
  allow_backorder: boolean
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ["id", "total", "items.*", "promotions.id"],
    filters: { id: orderId },
  })
  type Line = {
    id: string
    product_id: string
    variant_id: string | null
    quantity: number
    unit_price: number
    is_tax_inclusive: boolean
    metadata: Record<string, unknown> | null
  }
  const items = (order.items ?? []) as unknown as Line[]
  const lines = items.filter(
    (item) => item.metadata?.team_order_id === teamOrder.id && !item.variant_id
  )
  const lineOf = new Map(lines.map((line) => [line.product_id, line]))
  if (
    teamOrder.jerseys.some(
      (j) => Number(lineOf.get(j.product_id)?.quantity) !== j.quantity
    )
  ) {
    throw invalid(
      "The order was changed by hand and no longer matches this team order. Add the sizes by editing the order."
    )
  }

  const { result: change } = await beginOrderEditOrderWorkflow(container).run({
    input: {
      order_id: orderId,
      internal_note: `Sizes for ${teamOrder.team_name}`,
    },
  })
  try {
    if (order.promotions?.length) {
      await updateOrderChangeWorkflow(container).run({
        input: { id: change.id, carry_over_promotions: true },
      })
    }
    await orderEditAddNewItemWorkflow(container).run({
      input: {
        order_id: orderId,
        items: [...countSizes(teamOrder.players)].map(
          ([variant_id, { product_id, quantity }]) => {
            const line = lineOf.get(product_id)!
            return {
              variant_id,
              quantity,
              unit_price: line.unit_price,
              is_tax_inclusive: line.is_tax_inclusive,
              allow_backorder,
              metadata: line.metadata ?? {},
            }
          }
        ),
      },
    })
    const { result: preview } = await orderEditUpdateItemQuantityWorkflow(
      container
    ).run({
      input: {
        order_id: orderId,
        items: lines.map((line) => ({ id: line.id, quantity: 0 })),
      },
    })
    if (!MathBN.eq(preview.total, order.total)) {
      throw invalid(
        `Adding the sizes would change the order total from ${order.total} to ${preview.total}, so nothing was changed. Add them by editing the order.`
      )
    }
    await confirmOrderEditRequestWorkflow(container).run({
      input: { order_id: orderId },
    })
  } catch (error) {
    await cancelBeginOrderEditWorkflow(container)
      .run({ input: { order_id: orderId } })
      .catch((cause) =>
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .error(`Team order ${teamOrder.id}: ${cause.message}`)
      )
    throw error
  }
}

// The team, through the link

export type TeamLinkData = {
  team_name: string
  order_number: number
  expires_at: string
  submitted: boolean
  /** The design is approved, so the list is read-only. */
  locked: boolean
  revision: number
  jerseys: {
    product_id: string
    title: string
    thumbnail: string | null
    role: JerseyRole
    quantity: number
    sizes: TeamSize[]
  }[]
  players: TeamPlayer[]
}

async function getPlacedByToken(container: MedusaContainer, token: string) {
  const expired = () =>
    gone("This link has expired or was replaced. Please ask the shop for a new one.")
  const placed = await getPlaced(container, { link_token: token }).catch(() => {
    throw expired()
  })
  const { teamOrder, order } = placed
  if (
    order.canceled ||
    teamOrder.sizes_on_order ||
    !teamOrder.link_expires_at ||
    teamOrder.link_expires_at <= new Date()
  ) {
    throw expired()
  }
  return placed
}

/** Only what the team needs: nothing about the buyer, address or price. */
export async function getTeamLink(
  container: MedusaContainer,
  token: string
): Promise<TeamLinkData> {
  const { teamOrder, order } = await getPlacedByToken(container, token)
  const sizes = await loadSizes(container, teamOrder.jerseys)
  return {
    team_name: teamOrder.team_name,
    order_number: order.display_id,
    expires_at: teamOrder.link_expires_at!.toISOString(),
    submitted: teamOrder.status === "submitted",
    locked: isListLocked(teamOrder),
    revision: teamOrder.revision,
    jerseys: withSizes(teamOrder.jerseys, sizes),
    players: teamOrder.players,
  }
}

export async function saveTeamLink(
  container: MedusaContainer,
  token: string,
  input: { revision: number; players: TeamPlayer[]; submit: boolean }
) {
  const { teamOrder } = await getPlacedByToken(container, token)
  await locked(container, teamOrder.id, async () =>
    // Read again: the shop may have confirmed or replaced the link meanwhile.
    savePlayers(
      container,
      await getPlacedByToken(container, token),
      input,
      input.submit
    )
  )
}
