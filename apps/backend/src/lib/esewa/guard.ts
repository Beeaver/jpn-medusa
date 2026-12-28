import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { ESEWA_PROVIDER_ID } from "../../modules/esewa/lib"

/**
 * An eSewa payment belongs to one cart. The server says which one, not the
 * customer: otherwise one payment could be used for several carts.
 */
export async function esewaSessionGuard(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const bodies = [req.body, req.validatedBody].filter(
    (body): body is Record<string, unknown> => !!body && typeof body === "object"
  )
  if (bodies.some((body) => body.provider_id === ESEWA_PROVIDER_ID)) {
    const { data } = await req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "payment_collection",
        fields: ["cart.id", "cart.metadata"],
        filters: { id: req.params.id },
      })
    const cart = (
      data[0] as
        | { cart?: { id: string; metadata?: Record<string, unknown> | null } }
        | undefined
    )?.cart
    for (const body of bodies) {
      body.data = cart
        ? { cart_id: cart.id, channel: cart.metadata?.channel }
        : {}
    }
  }
  next()
}
