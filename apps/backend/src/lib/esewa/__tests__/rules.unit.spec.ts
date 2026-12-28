import { addRefund, nextCheckAt } from "../rules"

const HOUR = 3_600_000
const now = Date.parse("2026-12-28T12:00:00Z")
const payment = (age: number, values: object = {}) => ({
  status: null,
  order_id: null,
  problem: null,
  resolved_at: null,
  created_at: new Date(now - age),
  ...values,
})
const wait = (age: number, values?: object) => {
  const next = nextCheckAt(payment(age, values), now)
  return next && next.getTime() - now
}

describe("eSewa rules", () => {
  it("keeps asking about a payment until the answer can't change", () => {
    expect(wait(HOUR, { status: "NOT_FOUND" })).toBe(HOUR / 12)
    expect(wait(3 * HOUR, { status: "NOT_FOUND" })).toBeNull()
    expect(wait(3 * HOUR, { status: "CANCELED" })).toBeNull()
    expect(wait(3 * HOUR, { status: "PENDING" })).toBe(HOUR)
    expect(wait(3 * HOUR, { status: "AMBIGUOUS" })).toBe(HOUR)
    expect(wait(15 * 24 * HOUR, { status: "PENDING" })).toBeNull()
  })

  it("keeps trying to place the order of a paid cart", () => {
    const paid = { status: "COMPLETE" }
    expect(wait(HOUR, { ...paid, problem: "no_order" })).toBe(HOUR / 12)
    expect(wait(HOUR, { ...paid, order_id: "order_1" })).toBeNull()
    // Waits for the money to be sent back.
    expect(wait(HOUR, { ...paid, order_id: "order_1", problem: "extra" })).toBe(
      HOUR
    )
    expect(wait(HOUR, { ...paid, resolved_at: new Date(now) })).toBeNull()
  })

  it("adds up refunds that are still to be sent back", () => {
    const open = { refund_due: "100.1", resolved_at: null }
    expect(addRefund(open, 50.2).refund_due).toBe("150.3")
    // The first one was sent back already.
    expect(
      addRefund({ ...open, resolved_at: new Date(now) }, 50).refund_due
    ).toBe("50")
  })
})
