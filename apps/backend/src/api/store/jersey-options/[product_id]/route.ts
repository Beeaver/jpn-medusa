import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { coversSizes } from "../../../../lib/jersey-options/rules"
import {
  getPrintSettings,
  getSizeGuide,
  listJerseyProducts,
} from "../../../../lib/jersey-options/store"

/** What the product page offers besides sizes: a size guide and printing. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { product_id } = req.params
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const [products, settings, { data }] = await Promise.all([
    listJerseyProducts(req.scope, [product_id]),
    getPrintSettings(req.scope),
    query.graph({
      entity: "product_variant",
      fields: ["title"],
      filters: { product_id },
    }),
  ])
  const options = products.get(product_id)
  const guide = await getSizeGuide(req.scope, options)

  res.json({
    print:
      options?.personalise && settings.print_charge !== null
        ? { charge: settings.print_charge, note: settings.print_note }
        : null,
    // The default guide says nothing about, say, a scarf or children's sizes.
    size_guide:
      guide &&
      coversSizes(
        guide,
        data.map((variant) => variant.title ?? "")
      )
        ? {
            name: guide.name,
            measurements: guide.measurements,
            rows: guide.rows,
            note: guide.note,
          }
        : null,
  })
}
