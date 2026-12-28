import { orderEmail } from "../email"

const order = {
  number: 6001,
  link: "https://shop.test/order/order_1/confirmed",
  currency: "npr",
  lines: [{ title: "Home <b>", details: ["Size M", "Print: <i>7"], quantity: 1, total: 1700 }],
  items: 1700,
  discount: 200,
  delivery: 0,
  total: 1500,
  isPickup: false,
  method: "Inside Valley",
  address: ["Sita <u>"],
  payment: "paid" as const,
}

describe("orderEmail", () => {
  it("escapes what customers and staff typed", () => {
    const { html } = orderEmail(order)
    expect(html).toContain("Home &lt;b&gt;")
    expect(html).toContain("Print: &lt;i&gt;7")
    expect(html).toContain("Sita &lt;u&gt;")
  })

  it("shows a discount, free delivery and a payment", () => {
    const { subject, text } = orderEmail(order)
    expect(subject).toBe("Order 6001 received | Jersey Pasal Nepal")
    expect(text).toContain("Items: Rs. 1,700\nDiscount: -Rs. 200\nDelivery: Free\nTotal: Rs. 1,500")
    expect(text).toContain("We received your payment.")
  })
})
