/**
 * What staff limited to some channels may do in the admin API. Everything not
 * listed is refused, including routes added later by Medusa or a plugin.
 */

export type OrderRecord =
  | "order"
  | "return"
  | "claim"
  | "exchange"
  | "order_change"
  | "payment"
  | "payment_collection"
  | "fulfillment"
  | "reservation"
  | "team_order"

export type Rule = {
  methods: string[]
  /** Path below /admin. `:x` is one segment, a final `*` is any tail. */
  path: string
  /** `:id` is a record of this kind; its order must be in one of the channels. */
  record?: OrderRecord
  /** The body names an order, which must be in one of the channels. */
  bodyOrder?: true
  /** Force the list to orders in the channels. */
  list?: "by-channel" | "by-order"
  /** The response is order data that has been checked or filtered. */
  aboutOrder?: true
  special?: "search" | "draft-order" | "reservation" | "own-notifications"
}

const ALL = ["GET", "POST", "DELETE"]

/** Shared data everybody on the staff can read, but only owners can change. */
const READABLE = [
  "campaigns",
  "channel-stock",
  "cloud/announcements",
  "collections",
  "currencies",
  "customer-groups",
  "customers",
  "feature-flags",
  "fulfillment-providers",
  "fulfillment-sets",
  "inventory-items",
  "layouts",
  "locales",
  "modules",
  "payments/payment-providers",
  "plugins",
  "price-lists",
  "price-preferences",
  "product-categories",
  "product-options",
  "product-tags",
  "product-types",
  "product-variants",
  "products",
  "promotions",
  "property-labels",
  "refund-reasons",
  "regions",
  "reservations",
  "return-reasons",
  "sales-channels",
  "search-indexes",
  "shipping-option-types",
  "shipping-options",
  "shipping-profiles",
  "stock-locations",
  "stores",
  "tax-providers",
  "tax-rates",
  "tax-regions",
  "translations",
  "views",
]

/** Order records addressed by id, with everything below them. */
const byId = (path: string, record: OrderRecord): Rule[] => [
  { methods: ALL, path: `${path}/:id`, record, aboutOrder: true },
  { methods: ALL, path: `${path}/:id/*`, record, aboutOrder: true },
]

/** The first match wins, so fixed names come before `:id`. */
export const RULES: Rule[] = [
  { methods: ["GET"], path: "orders", list: "by-channel", aboutOrder: true },
  { methods: ["POST"], path: "orders/export", list: "by-channel", aboutOrder: true },
  ...byId("orders", "order"),

  { methods: ["GET"], path: "draft-orders", list: "by-channel", aboutOrder: true },
  { methods: ["POST"], path: "draft-orders", special: "draft-order", aboutOrder: true },
  ...byId("draft-orders", "order"),

  { methods: ["GET"], path: "returns", list: "by-order", aboutOrder: true },
  { methods: ["POST"], path: "returns", bodyOrder: true, aboutOrder: true },
  ...byId("returns", "return"),
  { methods: ["GET"], path: "claims", list: "by-order", aboutOrder: true },
  { methods: ["POST"], path: "claims", bodyOrder: true, aboutOrder: true },
  ...byId("claims", "claim"),
  { methods: ["GET"], path: "exchanges", list: "by-order", aboutOrder: true },
  { methods: ["POST"], path: "exchanges", bodyOrder: true, aboutOrder: true },
  ...byId("exchanges", "exchange"),

  { methods: ["POST"], path: "order-edits", bodyOrder: true, aboutOrder: true },
  // An order edit is addressed by the id of its order.
  ...byId("order-edits", "order"),
  ...byId("order-changes", "order_change"),

  { methods: ["GET"], path: "payments/payment-providers" },
  ...byId("payments", "payment"),
  { methods: ["POST"], path: "payment-collections", bodyOrder: true, aboutOrder: true },
  ...byId("payment-collections", "payment_collection"),
  ...byId("fulfillments", "fulfillment"),

  // The list route itself leaves out team orders of other channels.
  { methods: ["GET"], path: "team-orders", aboutOrder: true },
  ...byId("team-orders", "team_order"),

  // These routes offer limited staff only the shops of their own channels.
  { methods: ["GET", "POST"], path: "in-store-sales", aboutOrder: true },
  { methods: ["GET"], path: "in-store-sales/shops" },
  { methods: ["GET"], path: "in-store-sales/products" },
  { methods: ["POST"], path: "in-store-sales/:id/undo", record: "order", aboutOrder: true },

  // The report itself counts only the orders of their own channels.
  { methods: ["GET"], path: "sales-report", aboutOrder: true },

  // Setting stock aside for an order is part of handling the order.
  { methods: ["POST"], path: "reservations", special: "reservation" },
  { methods: ["POST", "DELETE"], path: "reservations/:id", record: "reservation" },

  { methods: ["GET"], path: "search", special: "search" },
  { methods: ["GET"], path: "notifications", special: "own-notifications" },

  { methods: ["GET", "POST"], path: "users/me" },
  { methods: ["GET"], path: "users" },
  { methods: ["GET"], path: "users/:id" },
  { methods: ["GET"], path: "staff-access/me" },

  ...READABLE.flatMap((path): Rule[] => [
    { methods: ["GET"], path },
    { methods: ["GET"], path: `${path}/*` },
  ]),
]

const compiled = RULES.map((rule) => ({
  rule,
  pattern: new RegExp(
    `^${rule.path
      .split("/")
      .map((part) =>
        part === "*" ? ".+" : part.startsWith(":") ? `(?<${part.slice(1)}>[^/]+)` : part
      )
      .join("/")}$`
  ),
}))

/** @param path still URL-encoded, below /admin, without the query string. */
export function findRule(
  method: string,
  path: string
): { rule: Rule; id?: string } | undefined {
  const trimmed = path.replace(/^\/+|\/+$/g, "")
  for (const { rule, pattern } of compiled) {
    const match = rule.methods.includes(method) && pattern.exec(trimmed)
    if (match) {
      try {
        const id = match.groups?.id
        return { rule, id: id && decodeURIComponent(id) }
      } catch {
        return undefined
      }
    }
  }
  return undefined
}
