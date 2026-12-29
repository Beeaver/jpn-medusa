import {
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { dropStaleCustomerToken } from "../lib/email-sign-in/stale-token"
import { esewaSessionGuard } from "../lib/esewa/guard"
import {
  orderPhoneGuard,
  paymentPhoneGuard,
  savedPhoneGuard,
  signUpPhoneGuard,
} from "../lib/phone/guard"
import { staffAccessGuard } from "../lib/staff-access/guard"
import { designUpload } from "../lib/team-orders/upload"
import { teamLineGuard } from "../lib/team-orders/guard"
import { SendSignInCode, VerifySignInCode } from "./store/sign-in-code/validators"

export default defineMiddlewares({
  routes: [
    {
      // No method: such middlewares run before all route validators.
      matcher: "/admin{*splat}",
      middlewares: [staffAccessGuard],
    },
    {
      matcher: "/admin/team-orders/:id/designs",
      method: ["POST"],
      middlewares: [designUpload],
    },
    {
      matcher: "/store/carts{*splat}",
      middlewares: [teamLineGuard],
    },
    {
      matcher: "/store{*splat}",
      middlewares: [dropStaleCustomerToken],
    },
    {
      matcher: "/store/carts/:id/complete",
      method: ["POST"],
      middlewares: [orderPhoneGuard],
    },
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      method: ["POST"],
      middlewares: [paymentPhoneGuard, esewaSessionGuard],
    },
    {
      matcher: "/store/customers",
      method: ["POST"],
      middlewares: [signUpPhoneGuard],
    },
    ...[
      "/store/customers/me",
      "/store/customers/me/addresses",
      "/store/customers/me/addresses/:address_id",
    ].map((matcher) => ({
      matcher,
      method: ["POST" as const],
      middlewares: [savedPhoneGuard],
    })),
    {
      matcher: "/store/sign-in-code",
      method: ["POST"],
      middlewares: [validateAndTransformBody(SendSignInCode as any)],
    },
    {
      matcher: "/store/sign-in-code/verify",
      method: ["POST"],
      middlewares: [validateAndTransformBody(VerifySignInCode as any)],
    },
  ],
})
