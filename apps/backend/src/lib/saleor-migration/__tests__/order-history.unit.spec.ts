import { methodOf, paymentMethodName, planFulfillments, planPayments, readableDetails } from "../order-history"
import type { SaleorOrderHistory, SaleorPayment } from "../source"

const at = new Date("2026-05-01")
const payment = (captured: number, refunds: number[] = []): SaleorPayment => ({
  id: `payment-${captured}`,
  gateway: "manual",
  methodType: null,
  reference: null,
  status: null,
  createdAt: at,
  captured,
  refunds: refunds.map((amount) => ({ amount, createdAt: at })),
  details: null,
})
const history = (values: Partial<SaleorOrderHistory>): SaleorOrderHistory => ({
  payments: [],
  fulfillments: [],
  collectionPoint: false,
  details: null,
  ...values,
})
const order = (total: number, paid: number) => ({ id: "1", total, paid, createdAt: at, chargeStatus: null })

describe("methodOf", () => {
  const by = (reference: string | null, details: Record<string, unknown> | null = null, gateway = "manual") =>
    methodOf({ gateway, methodType: null, reference }, details).label
  it("reads what staff typed", () => {
    for (const typed of ["phonepay+cash", "phonepay+ cash", "phone pay +case", "cash+fp", "phone pay and cash"]) {
      expect(by(typed)).toBe("Cash and PhonePay")
    }
    expect(["phone pay", "FonePay", "Cash", "Bank transfer"].map((t) => by(t))).toEqual(["PhonePay", "PhonePay", "Cash", "Bank"])
  })
  it("prefers the gateway, then the choice on the order, over the reference", () => {
    expect(by("123456789", { "Payment Method": "E Sewa" })).toBe("eSewa")
    expect(by("cash", { "Payment Method": "Bank" })).toBe("Bank")
    expect(by("cash", null, "saleor.app.esewa")).toBe("eSewa")
  })
  it("doesn't guess", () => {
    for (const other of ["155", "REFUND", "ORDER", "cashmere", null]) {
      expect(by(other)).toBe("Recorded by hand")
    }
  })
})

describe("planPayments", () => {
  it("leaves unpaid orders without a payment", () => {
    expect(planPayments(order(100, 0), history({ payments: [payment(0)] }))).toBeUndefined()
  })
  it("tells full from partial payments, and adds up refunds", () => {
    expect(planPayments(order(100, 40), history({ payments: [payment(40)] }))).toMatchObject({ status: "partially_captured", captured: 40, difference: 0 })
    expect(planPayments(order(100, 70), history({ payments: [payment(60), payment(40, [10, 20])] }))).toMatchObject({ status: "completed", captured: 100, refunded: 30, difference: 0 })
  })
  it("keeps the amount of an order whose payment is missing in Saleor", () => {
    const plan = planPayments(order(100, 100), history({}))
    expect(plan).toMatchObject({ captured: 100, difference: 0 })
    expect(plan!.payments).toHaveLength(1)
  })
  it("reports payments that don't match the order", () => {
    expect(planPayments(order(100, 100), history({ payments: [payment(80)] }))!.difference).toBe(-20)
  })
})

describe("planFulfillments", () => {
  const lines = [{ id: "a", quantity: 2 }] as any
  const parcel = (status: string, quantity: number) => ({ id: status, number: 1, status, tracking: "", createdAt: at, lines: [{ orderLineId: "a", quantity, warehouseId: null }] })
  it("counts what was handed over, never more than ordered", () => {
    const plan = planFulfillments({ shippingName: "Inside Valley", lines }, history({
      fulfillments: [parcel("fulfilled", 1), parcel("returned", 5), parcel("canceled", 2), parcel("waiting_for_approval", 1)],
    }))
    expect(plan.quantities.get("a")).toBe(2)
    expect(plan.fulfillments.map((f) => [f.source.status, f.delivered])).toEqual([["fulfilled", false], ["returned", false], ["canceled", false]])
  })
  it.each(["On Site", "Onsite", "Pickup at Pokhara"])("treats %s as handed over in the store", (shippingName) => {
    expect(planFulfillments({ shippingName, lines }, history({ fulfillments: [parcel("fulfilled", 1)] })).fulfillments[0].delivered).toBe(true)
  })
})

it("names payment methods the way staff know them", () => {
  expect(["mirumee.payments.dummy", "manual", "app:12:esewa", ""].map((g) => paymentMethodName(g))).toEqual(["Saleor Dummy gateway", "Recorded by hand", "Esewa", "Not recorded"])
  expect(paymentMethodName("mirumee.payments.stripe", "card")).toBe("Stripe (card)")
})

it("keeps only short text details", () => {
  expect(readableDetails({ ref: "x", n: 1, deep: { a: 1 }, empty: "" })).toEqual({ ref: "x", n: "1" })
})
