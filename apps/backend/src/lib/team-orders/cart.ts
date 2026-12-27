import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  generateEntityId,
  MedusaError,
  QueryContext,
} from "@medusajs/framework/utils"
import {
  addTeamOrderWorkflow,
  removeTeamOrderWorkflow,
} from "../../workflows/add-team-order"
import {
  checkPlayers,
  countJerseys,
  countSizes,
  invalid,
  MAX_JERSEYS,
  TeamJersey,
  TeamOrderInput,
  teamUnitPrice,
} from "./rules"
import { asTeamOrder, getPricing, listTeamProducts, teamOrders } from "./store"

type CartLine = { id: string; metadata?: Record<string, unknown> | null }

export async function getOpenCart(container: MedusaContainer, id: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [cart],
  } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "completed_at",
      "region_id",
      "currency_code",
      "sales_channel_id",
      "customer.id",
      "customer.groups.id",
      "items.id",
      "items.metadata",
    ],
    filters: { id },
  })
  if (!cart || cart.completed_at) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "This bag does not exist or is already ordered"
    )
  }
  return cart
}

/** A team order that is still in this cart. */
export async function getCartTeamOrder(
  container: MedusaContainer,
  cartId: string,
  id: string
) {
  const [cart, [row]] = await Promise.all([
    getOpenCart(container, cartId),
    teamOrders(container).listTeamOrders({ id, cart_id: cartId }, { take: 1 }),
  ])
  if (!row) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "This team order is no longer in the bag"
    )
  }
  const items = (cart.items ?? []) as (CartLine | null)[]
  return {
    teamOrder: asTeamOrder(row),
    lineIds: items.flatMap((item) =>
      item?.metadata?.team_order_id === id ? [item.id] : []
    ),
  }
}

/** Jerseys as they are on sale in the cart's channel, with their prices. */
export async function loadJerseys(
  container: MedusaContainer,
  cart: Awaited<ReturnType<typeof getOpenCart>>,
  ids: string[]
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "thumbnail",
      "status",
      "sales_channels.id",
      "variants.id",
      "variants.title",
      "variants.calculated_price.*",
    ],
    filters: { id: ids },
    context: {
      variants: {
        calculated_price: QueryContext({
          region_id: cart.region_id,
          currency_code: cart.currency_code,
          customer: cart.customer,
        }),
      },
    },
  })
  return new Map(
    data
      .filter(
        (product) =>
          product.status === "published" &&
          product.sales_channels?.some((c) => c?.id === cart.sales_channel_id)
      )
      .map((product) => [product.id, product])
  )
}

export async function addTeamOrder(
  container: MedusaContainer,
  input: TeamOrderInput
): Promise<string> {
  const ids = input.jerseys.map((j) => j.product_id)
  if (new Set(ids).size !== ids.length) {
    throw invalid("Each jersey can be in the list once")
  }
  const total = countJerseys(input.jerseys)
  if (total > MAX_JERSEYS) {
    throw invalid(
      `For more than ${MAX_JERSEYS} jerseys, please contact the shop`
    )
  }

  const [cart, pricing, roles] = await Promise.all([
    getOpenCart(container, input.cart_id),
    getPricing(container),
    listTeamProducts(container, ids),
  ])
  if (pricing.min_quantity && total < pricing.min_quantity) {
    throw invalid(`A team order starts at ${pricing.min_quantity} jerseys`)
  }

  const products = await loadJerseys(container, cart, ids)
  const jerseys: TeamJersey[] = input.jerseys.map(({ product_id, quantity }) => {
    const product = products.get(product_id)
    const role = roles.get(product_id)
    if (!product || !role) {
      throw invalid("One of the jerseys can't be ordered for a team")
    }
    return {
      product_id,
      title: product.title,
      thumbnail: product.thumbnail ?? null,
      role,
      quantity,
    }
  })

  type Variant = {
    id: string
    calculated_price?: {
      calculated_amount: number | null
      is_calculated_price_tax_inclusive: boolean
    } | null
  }
  /** Only sizes with a price are on sale. */
  const variantsOf = (productId: string) =>
    ((products.get(productId)?.variants ?? []) as unknown as Variant[]).filter(
      (v) => v.calculated_price?.calculated_amount != null
    )

  const id = generateEntityId(undefined, "team")
  const metadata = { team_order_id: id, team_name: input.team_name }
  const changesPrice =
    !!pricing.printing_charge || teamUnitPrice(100, total, pricing) !== 100
  const customPrice = ({ calculated_price: price }: Variant) => ({
    unit_price: teamUnitPrice(price!.calculated_amount!, total, pricing),
    is_tax_inclusive: price!.is_calculated_price_tax_inclusive,
  })

  const items = input.players
    ? sizedLines(input.players)
    : jerseys.map((jersey) => {
        const product = products.get(jersey.product_id)!
        const variants = variantsOf(jersey.product_id)
        const amounts = new Set(
          variants.map((v) => v.calculated_price!.calculated_amount)
        )
        if (amounts.size !== 1) {
          throw invalid(
            `${jersey.title} costs a different amount in some sizes, so please choose the sizes now`
          )
        }
        return {
          title: jersey.title,
          product_id: jersey.product_id,
          product_title: jersey.title,
          product_handle: product.handle,
          variant_title: "Sizes to follow",
          thumbnail: jersey.thumbnail ?? undefined,
          quantity: jersey.quantity,
          // Without a size Medusa has no shipping profile to check. The line
          // is replaced by real sizes before anything is sent out.
          requires_shipping: false,
          metadata,
          ...customPrice(variants[0]),
        }
      })

  function sizedLines(players: NonNullable<TeamOrderInput["players"]>) {
    checkPlayers(
      players,
      jerseys,
      new Map(
        ids.map((pid) => [pid, new Set(variantsOf(pid).map((v) => v.id))])
      ),
      true
    )
    return [...countSizes(players)].map(
      ([variant_id, { product_id, quantity }]) => ({
        variant_id,
        quantity,
        metadata,
        // Without a team price, Medusa keeps pricing the line itself.
        ...(changesPrice
          ? customPrice(variantsOf(product_id).find((v) => v.id === variant_id)!)
          : {}),
      })
    )
  }

  const replaced = input.replaces
    ? await getCartTeamOrder(container, cart.id, input.replaces)
    : undefined

  await addTeamOrderWorkflow(container).run({
    input: {
      team_order: {
        id,
        cart_id: cart.id,
        team_name: input.team_name,
        status: input.players ? "ready" : "collecting",
        sizes_on_order: !!input.players,
        jerseys,
        players: input.players ?? [],
      },
      items,
      replaces: replaced && {
        id: replaced.teamOrder.id,
        line_ids: replaced.lineIds,
      },
    },
  })
  return id
}

export async function removeTeamOrder(
  container: MedusaContainer,
  cartId: string,
  id: string
) {
  const { lineIds } = await getCartTeamOrder(container, cartId, id)
  await removeTeamOrderWorkflow(container).run({
    input: { cart_id: cartId, id, line_ids: lineIds },
  })
}
