import { defineMiddlewares } from "@medusajs/framework/http"
import { staffAccessGuard } from "../lib/staff-access/guard"
import { teamLineGuard } from "../lib/team-orders/guard"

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
  ],
})
