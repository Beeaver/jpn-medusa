import { Badge, Button, Container, Heading, Input, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import {
  dayInNepal,
  PAYMENT_METHODS,
  SalesOfDay,
  Shop,
} from "../../lib/in-store-sales/shared"
import { describePayments, money, useUndoSale } from "../lib/in-store-sales"
import { adminFetch } from "../lib/staff-access"

const timeInNepal = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    timeZone: "Asia/Kathmandu",
    hour: "numeric",
    minute: "2-digit",
  })

export const DaySales = ({ shop }: { shop: Shop }) => {
  const today = dayInNepal(new Date())
  const [date, setDate] = useState(today)
  const undo = useUndoSale()
  const { data, error } = useQuery({
    queryKey: ["in-store-sales", "day", shop.id, date],
    queryFn: () =>
      adminFetch<SalesOfDay>(
        `in-store-sales?${new URLSearchParams({ shop_id: shop.id, date })}`
      ),
  })
  const count = data?.sales.filter((s) => !s.canceled).length ?? 0

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6">
        <div>
          <Heading level="h2">
            {data ? money(data.total) : "Sales of the day"}
          </Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {!data
              ? ""
              : [
                  `${count} ${count === 1 ? "sale" : "sales"} at ${shop.name}`,
                  ...data.by_method.map(
                    (p) => `${PAYMENT_METHODS[p.method]} ${money(p.amount)}`
                  ),
                ].join(" · ")}
          </Text>
        </div>
        <Input
          type="date"
          aria-label="Day"
          max={today}
          value={date}
          onChange={(event) => setDate(event.target.value || today)}
        />
      </div>
      {error || !data?.sales.length ? (
        <Text size="small" className="text-ui-fg-subtle px-4 py-4 sm:px-6">
          {error
            ? error.message
            : data
            ? "No in-store sales on this day."
            : "Loading…"}
        </Text>
      ) : (
        data.sales.map((sale) => (
          <div
            key={sale.order_id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
          >
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex items-center gap-2">
                <Link
                  to={`/orders/${sale.order_id}`}
                  className="text-ui-fg-interactive txt-compact-small-plus"
                >
                  {`#${sale.display_id}`}
                </Link>
                <Text size="small" className="text-ui-fg-subtle">
                  {[timeInNepal(sale.created_at), sale.sold_by]
                    .filter(Boolean)
                    .join(", ")}
                </Text>
                {sale.canceled && (
                  <Badge size="2xsmall" color="red">
                    Undone
                  </Badge>
                )}
              </div>
              {sale.items.map((item) => (
                <Text key={item} size="small">
                  {item}
                </Text>
              ))}
            </div>
            <div className={sale.canceled ? "text-right line-through" : "text-right"}>
              <Text size="small" weight="plus">
                {money(sale.total)}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                {describePayments(sale.payments)}
              </Text>
            </div>
            {!sale.canceled && (
              <Button
                variant="secondary"
                disabled={undo.isPending}
                onClick={() => undo.ask(sale)}
              >
                Undo
              </Button>
            )}
          </div>
        ))
      )}
    </Container>
  )
}
