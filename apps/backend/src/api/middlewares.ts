import {
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { dropStaleCustomerToken } from "../lib/email-sign-in/stale-token"
import { staffAccessGuard } from "../lib/staff-access/guard"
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
      matcher: "/store/carts{*splat}",
      middlewares: [teamLineGuard],
    },
    {
      matcher: "/store{*splat}",
      middlewares: [dropStaleCustomerToken],
    },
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
