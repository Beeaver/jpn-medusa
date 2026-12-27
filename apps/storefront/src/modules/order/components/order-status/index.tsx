import type { OrderStatus as Status } from "@lib/util/order"

export default function OrderStatus({ label, isActive }: Status) {
  return (
    <span
      className={`inline-block whitespace-nowrap border px-2 py-1 text-xs font-semibold ${
        isActive
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-muted text-foreground"
      }`}
      data-testid="order-status"
    >
      {label}
    </span>
  )
}
