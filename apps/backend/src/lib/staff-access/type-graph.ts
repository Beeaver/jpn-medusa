import { MedusaModule } from "@medusajs/framework/modules-sdk"

/**
 * Admin requests can ask for related data with `?fields=`, for example
 * `/admin/customers/x?fields=*orders`. This decides which of those paths a
 * channel-limited staff member may follow.
 *
 * It uses the type graph of the installed modules. Order data may be reached
 * from the order the request is about, which has already been checked, but
 * never by stepping into it from shared data such as a customer or a region.
 */

/** Type name -> field name -> type name. */
export type TypeGraph = Map<string, Map<string, Set<string>>>

/** Types that hold one order's data, or credentials. */
const PRIVATE_TYPES =
  /^(Order\w*|Return|Cart|CreditLine|LineItem\w*|ShippingMethod\w*|Payment|PaymentCollection|PaymentSession|Capture|Refund|Fulfillment|FulfillmentItem|FulfillmentLabel|FulfillmentAddress|AccountHolder|ApiKey|User|Invite|AuthIdentity|ProviderIdentity|EmailSignInRequest|WorkflowExecution|Saleor\w*|TeamOrder\w*|EsewaTransaction|Link\w*(Order|Cart|Return|AccountHolder|ApiKey)\w*)$/

/** Fields the module schemas leave out although the API serves them. */
const EXTRA_FIELDS: [string, string, string][] = [
  ["ProductVariant", "prices", "Price"],
  ["ProductVariant", "calculated_price", "Price"],
  ["ShippingOption", "prices", "Price"],
  ["ShippingOption", "calculated_price", "Price"],
]

/** Names that are refused on shared data even if no schema mentions them. */
const PRIVATE_NAMES =
  /^(orders?|order_items|carts?|cart_items|line_items|returns?|claims?|exchanges?|payments?|payment_(collections?|sessions?)|captures|refunds|fulfillments?|account_holders?|api_keys?|publishable_api_keys)$|^(order|cart|return|account_holder|api_keys?)_link$/

export const isPrivateType = (type: string) => PRIVATE_TYPES.test(type)

export function parseTypeGraph(schemas: string[]): TypeGraph {
  const graph: TypeGraph = new Map()
  const add = (type: string, field: string, target: string) => {
    const fields = graph.get(type) ?? new Map<string, Set<string>>()
    fields.set(field, (fields.get(field) ?? new Set()).add(target))
    graph.set(type, fields)
  }
  for (const schema of schemas) {
    for (const [, type, body] of schema.matchAll(
      /\btype\s+(\w+)[^{]*\{([^}]*)\}/g
    )) {
      for (const [, field, target] of body.matchAll(
        /(\w+)\s*(?:\([^)]*\))?\s*:\s*\[?\s*(\w+)/g
      )) {
        add(type, field, target)
      }
    }
  }
  for (const [type, field, target] of EXTRA_FIELDS) {
    add(type, field, target)
  }
  // Drop scalars and enums: only fields that lead to another type matter.
  for (const fields of graph.values()) {
    for (const [field, targets] of fields) {
      for (const target of targets) {
        if (!graph.has(target)) {
          targets.delete(target)
        }
      }
      if (!targets.size) {
        fields.delete(field)
      }
    }
  }
  return graph
}

let installed: TypeGraph | undefined

export function installedTypeGraph(): TypeGraph {
  if (!installed) {
    const graph = parseTypeGraph(
      MedusaModule.getAllJoinerConfigs().map((config) =>
        typeof config.schema === "string" ? config.schema : ""
      )
    )
    if (!graph.has("Order") || !graph.has("Customer")) {
      // Without the graph nothing can be judged, so refuse instead of guessing.
      throw new Error("Staff access: the module schemas could not be read")
    }
    installed = graph
  }
  return installed
}

/**
 * @param path e.g. `items.variant.product.title` or `customer.*`
 * @param aboutOrder true when the request is about an order that has already
 * been checked, or a list that is already filtered by channel.
 */
export function isFieldAllowed(
  graph: TypeGraph,
  path: string,
  aboutOrder: boolean
): boolean {
  const star = path.startsWith("*") || path.endsWith(".*")
  const segments = path
    .replace(/^\*/, "")
    .replace(/\.?\*$/, "")
    .split(".")
    .filter(Boolean)

  let types = [...graph.keys()].filter((t) => isPrivateType(t) === aboutOrder)

  for (const [index, segment] of segments.entries()) {
    const next = new Set<string>()
    for (const type of types) {
      for (const target of graph.get(type)?.get(segment) ?? []) {
        if (isPrivateType(target) && !isPrivateType(type)) {
          return false
        }
        next.add(target)
      }
    }
    if (!next.size) {
      // Not a known relation. A plain column is fine at the end of a path.
      const last = index === segments.length - 1
      return (
        last &&
        !star &&
        (types.every(isPrivateType) || !PRIVATE_NAMES.test(segment))
      )
    }
    types = [...next]
  }
  return true
}
