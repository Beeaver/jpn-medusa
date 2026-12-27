import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { addToCartWorkflow } from "@medusajs/medusa/core-flows"
import { getOpenCart, loadJerseys } from "../team-orders/cart"
import { invalid } from "../team-orders/rules"
import { PRINT_KEY } from "./print"
import { PersonalisedItemInput } from "./rules"
import { getPrintCharge } from "./store"

type PricedVariant = {
  id: string
  calculated_price?: {
    calculated_amount: number | null
    is_calculated_price_tax_inclusive: boolean
  } | null
}

/**
 * Adds a jersey with a name and number to a cart. The price is set here, so it
 * always includes the shop's own charge. The same print and size again raises
 * the quantity of the line that is there.
 */
export async function addPersonalisedItem(
  container: MedusaContainer,
  { cart_id, variant_id, quantity, name, number }: PersonalisedItemInput
) {
  if (!name && !number) {
    throw invalid("Add a name or a number to print")
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [cart, { data: found }] = await Promise.all([
    getOpenCart(container, cart_id),
    query.graph({
      entity: "product_variant",
      fields: ["id", "product_id"],
      filters: { id: variant_id },
    }),
  ])
  const productId = found[0]?.product_id
  if (!productId) {
    throw invalid("This size is not on sale")
  }

  const charge = await getPrintCharge(container, productId)
  const product = (await loadJerseys(container, cart, [productId])).get(
    productId
  )
  const price = (
    (product?.variants ?? []) as unknown as PricedVariant[]
  ).find((variant) => variant.id === variant_id)?.calculated_price
  if (price?.calculated_amount == null) {
    throw invalid("This size is not on sale")
  }

  await addToCartWorkflow(container).run({
    input: {
      cart_id,
      items: [
        {
          variant_id,
          quantity,
          unit_price: price.calculated_amount + charge,
          is_tax_inclusive: price.is_calculated_price_tax_inclusive,
          metadata: { [PRINT_KEY]: { name, number, charge } },
        },
      ],
    },
  })
}
