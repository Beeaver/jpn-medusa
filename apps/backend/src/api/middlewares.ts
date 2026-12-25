import { defineMiddlewares } from "@medusajs/framework/http"
import { staffAccessGuard } from "../lib/staff-access/guard"

export default defineMiddlewares({
  routes: [
    {
      // No method: such middlewares run before all route validators.
      matcher: "/admin{*splat}",
      middlewares: [staffAccessGuard],
    },
  ],
})
