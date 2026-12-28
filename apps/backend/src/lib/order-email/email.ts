import { emailButton, emailPage, escapeHtml, SHOP } from "../email/layout"

export type OrderEmailLine = {
  title: string
  /** Size, print or team: whatever tells it apart from the same product. */
  details: string[]
  quantity: number
  total: number
}

export type OrderEmail = {
  number: number
  link: string
  currency: string
  lines: OrderEmailLine[]
  items: number
  discount: number
  delivery: number
  total: number
  isPickup: boolean
  /** The chosen delivery or pickup, as named at checkout. */
  method: string
  address: string[]
  payment: "paid" | "due"
}

/** Worded as in the store: "Rs. 2,150". */
const money = (amount: number, currency: string) =>
  `${currency === "npr" ? "Rs." : currency.toUpperCase()} ${new Intl.NumberFormat("en-NP", { maximumFractionDigits: 2 }).format(amount)}`

const paymentText = ({ payment, isPickup }: OrderEmail) =>
  payment === "paid"
    ? "We received your payment."
    : isPickup
      ? "You pay when you collect it at the shop."
      : "You pay in cash on delivery."

/** The email a customer gets right after ordering. */
export function orderEmail(order: OrderEmail) {
  const amount = (value: number) => money(value, order.currency)
  const totals: [string, string][] = [
    ["Items", amount(order.items)],
    ...(order.discount ? [["Discount", `-${amount(order.discount)}`] as [string, string]] : []),
    [order.isPickup ? "Pickup" : "Delivery", order.delivery ? amount(order.delivery) : "Free"],
    ["Total", amount(order.total)],
  ]
  const where = (order.isPickup ? [order.method] : [order.method, ...order.address]).filter(Boolean)
  const heading = order.isPickup ? "Pickup" : "Delivery"
  const intro = "We have your order and will contact you if anything is unclear."
  const cell = "padding:10px 0;font-size:14px;line-height:1.5;vertical-align:top;border-top:1px solid #e4e4e7"

  return {
    subject: `Order ${order.number} received | ${SHOP}`,
    text: [
      `Thank you for your order ${order.number}`,
      intro,
      order.lines
        .map((l) => `${l.quantity} x ${[l.title, ...l.details].join(", ")}: ${amount(l.total)}`)
        .join("\n"),
      totals.map(([label, value]) => `${label}: ${value}`).join("\n"),
      paymentText(order),
      `${heading}:\n${where.join("\n")}`,
      `See your order:\n${order.link}`,
    ].join("\n\n"),
    html: emailPage(`
        <p style="margin:0 0 8px;font-size:18px;font-weight:bold">Thank you for your order ${order.number}</p>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.5">${intro}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${order.lines
          .map(
            (l) => `
          <tr><td style="${cell}">${l.quantity} &times; ${escapeHtml(l.title)}${l.details
            .map((d) => `<br><span style="color:#52525b">${escapeHtml(d)}</span>`)
            .join("")}</td><td align="right" style="${cell};white-space:nowrap;padding-left:12px">${amount(l.total)}</td></tr>`
          )
          .join("")}${totals
      .map(([label, value], i) => {
        const style = `${cell}${i ? ";border-top:0;padding-top:0" : ""}${label === "Total" ? ";font-weight:bold" : ""}`
        return `
          <tr><td style="${style}">${label}</td><td align="right" style="${style};white-space:nowrap">${value}</td></tr>`
      })
      .join("")}
        </table>
        <p style="margin:14px 0 24px;font-size:15px;line-height:1.5">${paymentText(order)}</p>
        <p style="margin:0 0 4px;font-size:15px;font-weight:bold">${heading}</p>
        <p style="margin:0 0 24px;font-size:14px;line-height:1.5">${where.map(escapeHtml).join("<br>")}</p>
        <p style="margin:0">${emailButton(escapeHtml(order.link), "See your order")}</p>`),
  }
}
