/** How the order is paid, and what is still to pay. */
export default function OrderPayment({
  method,
  status,
}: {
  method?: string
  status?: string
}) {
  return (
    <div className="text-sm">
      {method && <p data-testid="payment-method">{method}</p>}
      {status && <p data-testid="payment-status">{status}</p>}
    </div>
  )
}
