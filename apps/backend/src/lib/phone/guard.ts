import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { isPhone } from "./phone"

const refuse = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)

type OpenCart = {
  completed_at?: string | Date | null
  shipping_address?: { phone?: string | null } | null
}

const CART_FIELDS = ["completed_at", "shipping_address.phone"]

/** A cart that is an order already can be completed again to get that order. */
function requirePhone(cart?: OpenCart | null) {
  if (cart && !cart.completed_at && !isPhone(cart.shipping_address?.phone)) {
    throw refuse("Please add a valid phone number to place your order.")
  }
}

/**
 * Customers place an order only with a phone number. Staff can still create
 * orders without one, and so can the job that finds eSewa payments: a customer
 * who has paid must get their order.
 */
export async function orderPhoneGuard(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: CART_FIELDS,
      filters: { id: req.params.id },
    })
  requirePhone(data[0] as OpenCart)
  next()
}

/** The same rule before a payment starts, so nobody pays and is then refused. */
export async function paymentPhoneGuard(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "payment_collection",
      fields: CART_FIELDS.map((field) => `cart.${field}`),
      filters: { id: req.params.id },
    })
  requirePhone((data[0] as { cart?: OpenCart } | undefined)?.cart)
  next()
}

/** A profile or address that is saved with a phone number needs a valid one. */
export function savedPhoneGuard(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const { phone } = (req.body ?? {}) as { phone?: unknown }
  if (phone !== undefined && !isPhone(phone)) {
    throw refuse("Please enter a valid phone number.")
  }
  next()
}

/** Signing up takes only an email, so the phone number may be left out. */
export function signUpPhoneGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const { phone } = (req.body ?? {}) as { phone?: unknown }
  return phone ? savedPhoneGuard(req, res, next) : next()
}
