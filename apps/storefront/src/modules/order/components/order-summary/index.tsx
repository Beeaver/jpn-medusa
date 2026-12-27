import { toStoreTotals } from "@lib/util/bag"
import { convertToLocale } from "@lib/util/money"
import { getOrderPayment } from "@lib/util/order"
import { HttpTypes } from "@medusajs/types"

/** Totals as in the bag, and how the order is paid. */
export default function OrderSummary({
  order,
}: {
  order: HttpTypes.StoreOrder
}) {
  const payment = getOrderPayment(order)

  return (
    <section className="bg-muted p-5" data-testid="order-summary">
      <h2 className="font-semibold">Summary</h2>
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        {toStoreTotals(order).map(({ label, amount }) => (
          <div
            key={label}
            className="flex justify-between gap-4 last:border-t last:border-border last:pt-3 last:text-base last:font-semibold"
          >
            <dt>{label}</dt>
            <dd className="tabular-nums">
              {label === "Delivery" && !amount
                ? "Free"
                : `${amount < 0 ? "- " : ""}${convertToLocale({
                    amount: Math.abs(amount),
                    currency_code: order.currency_code,
                  })}`}
            </dd>
          </div>
        ))}
      </dl>
      {(payment.method || payment.status) && (
        <div className="mt-4 border-t border-border pt-4 text-sm">
          <h3 className="font-semibold">Payment</h3>
          {payment.method && (
            <p className="mt-1" data-testid="payment-method">
              {payment.method}
            </p>
          )}
          {payment.status && (
            <p data-testid="payment-status">{payment.status}</p>
          )}
        </div>
      )}
    </section>
  )
}
