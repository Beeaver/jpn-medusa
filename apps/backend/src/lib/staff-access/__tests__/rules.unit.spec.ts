import { restrictFilter } from "../guard"
import { findRule } from "../rules"
import { isFieldAllowed, parseTypeGraph } from "../type-graph"

describe("findRule", () => {
  it("checks the order behind order records", () => {
    expect(findRule("GET", "/orders/order_1")).toMatchObject({
      id: "order_1",
      rule: { record: "order" },
    })
    expect(findRule("POST", "/orders/order_1/cancel/")?.rule.record).toBe("order")
    expect(findRule("POST", "/payments/pay_1/refund")?.rule.record).toBe("payment")
    expect(findRule("POST", "/orders/export")?.rule.list).toBe("by-channel")
  })

  it("lets limited staff read shared data but not change it", () => {
    expect(findRule("GET", "/products/prod_1/variants")).toBeDefined()
    expect(findRule("GET", "/channel-stock")).toBeDefined()
    expect(findRule("POST", "/products/prod_1")).toBeUndefined()
    expect(findRule("DELETE", "/customers/cus_1")).toBeUndefined()
  })

  it("ties a team order to its order, and leaves the setup to owners", () => {
    expect(findRule("GET", "/team-orders")?.rule.aboutOrder).toBe(true)
    expect(findRule("POST", "/team-orders/team_1/confirm")).toMatchObject({
      id: "team_1",
      rule: { record: "team_order" },
    })
  })

  it("lets limited staff record sales, and undo those of their channels", () => {
    expect(findRule("POST", "/in-store-sales")).toBeDefined()
    expect(findRule("GET", "/in-store-sales/products")).toBeDefined()
    expect(findRule("POST", "/in-store-sales/order_1/undo")).toMatchObject({
      id: "order_1",
      rule: { record: "order" },
    })
  })

  it.each([
    ["GET", "/team-setup"],
    ["POST", "/team-setup/products"],
    ["GET", "/api-keys"],
    ["GET", "/invites"],
    ["GET", "/payments"],
    ["GET", "/staff-access"],
    ["POST", "/staff-access"],
    ["GET", "/workflows-executions"],
    ["GET", "/audit-logs"],
    ["GET", "/uploads/file_1"],
    ["POST", "/users/user_1"],
    ["GET", "/anything-new"],
    ["GET", "/Orders"],
    ["GET", "/orders/%"],
    ["PUT", "/orders/order_1"],
  ])("refuses %s %s", (method, path) => {
    expect(findRule(method, path)).toBeUndefined()
  })
})

describe("restrictFilter", () => {
  it.each([
    [undefined, ["a", "b"]],
    [["b", "c"], ["b"]],
    ["a", ["a"]],
    [["c"], ["none"]],
    [{ $ne: "a" }, ["none"]],
  ])("turns %j into %j", (asked, expected) => {
    const filters: Record<string, unknown> = { x: asked }
    restrictFilter(filters, "x", ["a", "b"])
    expect(filters.x).toEqual(expected)
  })
})

describe("isFieldAllowed", () => {
  const graph = parseTypeGraph([
    `type Order { id: ID! items: [OrderLineItem] customer: Customer region: Region }
     type OrderLineItem { title: String variant: ProductVariant }
     type ProductVariant { id: ID! title: String }
     type Customer { email: String addresses: [CustomerAddress]! }
     type CustomerAddress { city: String }
     type Region { name: String }
     extend type Customer { orders: [Order] }
     extend type Region { orders: [Order] }
     extend type ProductVariant { order_items: [OrderLineItem] }`,
  ])

  it.each([
    ["id", true],
    ["items.variant.title", true],
    ["customer.*", true],
    ["customer.addresses.city", true],
    ["customer.orders", false],
    ["customer.orders.id", false],
    ["region.orders.*", false],
    ["items.variant.order_items.title", false],
    ["customer.unknown.id", false],
  ])("on an order: %s is %s", (path, allowed) => {
    expect(isFieldAllowed(graph, path, true)).toBe(allowed)
  })

  it.each([
    ["email", true],
    ["addresses.*", true],
    ["orders", false],
    ["*orders", false],
    ["orders.total", false],
    ["payments", false],
    ["order_link", false],
  ])("on shared data: %s is %s", (path, allowed) => {
    expect(isFieldAllowed(graph, path, false)).toBe(allowed)
  })
})
