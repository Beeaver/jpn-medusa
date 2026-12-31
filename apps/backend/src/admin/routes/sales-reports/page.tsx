import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ChartBar, ChevronLeft, ChevronRight } from "@medusajs/icons"
import {
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Tabs,
  Text,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { dayInNepal } from "../../../lib/in-store-sales/shared"
import {
  addDays,
  Figures,
  Period,
  PeriodFigures,
  PERIODS,
  SalesReport,
  shiftPeriod,
  startOf,
} from "../../../lib/sales-report/shared"
import { SalesChart } from "../../components/sales-chart"
import { money } from "../../lib/in-store-sales"
import { adminFetch } from "../../lib/staff-access"

const NAMES: Record<Period, { tab: string; current: string; before: string; list: string }> = {
  day: { tab: "Daily", current: "Today", before: "day before", list: "14 days" },
  week: { tab: "Weekly", current: "This week", before: "week before", list: "12 weeks" },
  month: { tab: "Monthly", current: "This month", before: "month before", list: "12 months" },
}

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    ...options,
    timeZone: "UTC",
  })

function nameOf(period: Period, { from, to }: { from: string; to: string }): string {
  switch (period) {
    case "day":
      return format(from, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    case "week":
      return `${format(from, { day: "numeric", month: "short" })} to ${format(to, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`
    case "month":
      return format(from, { month: "long", year: "numeric" })
  }
}

/** Without the year, for the narrow first column on a phone. */
const rowNameOf = (period: Period, { from, to }: PeriodFigures) =>
  period === "month"
    ? format(from, { month: "short", year: "numeric" })
    : period === "week"
      ? `${tickOf(period)(from)} to ${tickOf(period)(to)}`
      : format(from, { weekday: "short", day: "numeric", month: "short" })

const tickOf = (period: Period) => (from: string) =>
  format(from, period === "month" ? { month: "short" } : { day: "numeric", month: "short" })

const count = (n: number) => n.toLocaleString("en-IN")

const Tile = ({
  label,
  value,
  before,
  className = "",
  children,
}: {
  label: string
  value: string
  before: string
  className?: string
  children?: ReactNode
}) => (
  <Container className={`px-4 py-4 sm:px-6 ${className}`}>
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    <Text size="xlarge" weight="plus" className="text-2xl">
      {value}
    </Text>
    <Text size="small" className="text-ui-fg-subtle">
      {before}
    </Text>
    {children}
  </Container>
)

const HEAD_BASE = "txt-compact-small-plus text-ui-fg-subtle py-2 font-medium"
const FIRST_HEAD = `${HEAD_BASE} text-left`
const HEAD = `${HEAD_BASE} pl-3 text-right`
const CELL = "py-2.5 pl-3 text-right tabular-nums whitespace-nowrap"

const FigureCells = ({ figures }: { figures: Figures }) => (
  <>
    <td className={CELL}>{count(figures.orders)}</td>
    <td className={CELL}>{count(figures.products)}</td>
    <td className={CELL}>{money(figures.amount)}</td>
  </>
)

const FigureHeads = () => (
  <>
    <th className={HEAD}>Orders</th>
    <th className={HEAD}>Products</th>
    <th className={HEAD}>Amount</th>
  </>
)

const ByChannel = ({ report, chosen }: { report: SalesReport; chosen: PeriodFigures }) => (
  <Container className="px-4 py-4 sm:px-6">
    <Heading level="h2">By channel</Heading>
    <table className="txt-compact-small mt-2 w-full">
      <thead>
        <tr className="border-ui-border-base border-b">
          <th className={FIRST_HEAD}>Channel</th>
          <FigureHeads />
        </tr>
      </thead>
      {report.channels.map((channel, index) => {
        const figures = chosen.channels[index]
        return (
          <tbody key={channel.id} className="border-ui-border-base border-b">
            <tr>
              <td className="py-2.5">{channel.name}</td>
              <FigureCells figures={figures} />
            </tr>
            {figures.in_store.orders > 0 && (
              <tr className="text-ui-fg-subtle">
                <td className="pb-2.5 pl-3">of which in-store sales</td>
                <FigureCells figures={figures.in_store} />
              </tr>
            )}
          </tbody>
        )
      })}
      {report.channels.length > 1 && (
        <tbody>
          <tr className="font-medium">
            <td className="py-2.5">Total</td>
            <FigureCells figures={chosen.total} />
          </tr>
        </tbody>
      )}
    </table>
  </Container>
)

const Trend = ({
  report,
  onChoose,
}: {
  report: SalesReport
  onChoose: (day: string) => void
}) => {
  const { period, channels, periods } = report
  const last = periods.at(-1)!
  return (
    <Container className="divide-y p-0">
      <div className="px-4 py-4 sm:px-6">
        <Heading level="h2">{`${NAMES[period].list} up to ${nameOf(period === "week" ? "day" : period, {
          from: last[period === "week" ? "to" : "from"],
          to: last.to,
        })}`}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Sales amount. Tap a bar or a row to open it above.
        </Text>
      </div>
      <SalesChart
        report={report}
        tick={tickOf(period)}
        label={(p) => nameOf(period, p)}
        onChoose={onChoose}
      />
      <div className="overflow-x-auto px-4 py-2 sm:px-6">
        <table className="txt-compact-small w-full">
          <thead>
            <tr className="border-ui-border-base border-b">
              <th className={FIRST_HEAD}>{period[0].toUpperCase() + period.slice(1)}</th>
              <FigureHeads />
              {channels.length > 1 &&
                channels.map((channel) => (
                  <th key={channel.id} className={HEAD}>
                    {channel.name}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {[...periods].reverse().map((p) => (
              <tr
                key={p.from}
                className="border-ui-border-base hover:bg-ui-bg-base-hover cursor-pointer border-b last:border-0"
                onClick={() => onChoose(p.from)}
              >
                <td className="whitespace-nowrap py-2.5">{rowNameOf(period, p)}</td>
                <FigureCells figures={p.total} />
                {channels.length > 1 &&
                  p.channels.map((channel) => (
                    <td key={channel.channel_id} className={`${CELL} text-ui-fg-subtle`}>
                      {money(channel.amount)}
                    </td>
                  ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Container>
  )
}

const SalesReportsPage = () => {
  const [params, setParams] = useSearchParams()
  const today = dayInNepal(new Date())
  const asked = params.get("period") as Period
  const period = PERIODS.includes(asked) ? asked : "day"
  const date = params.get("date") || today
  const start = startOf(period, date)
  const isCurrent = start === startOf(period, today)

  /** Without a date the page stays on today, also when left open overnight. */
  const go = (next: Period, day: string) =>
    setParams(
      {
        period: next,
        ...(startOf(next, day) >= startOf(next, today) ? {} : { date: day }),
      },
      { replace: true }
    )

  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ["orders", "sales-report", period, start],
    queryFn: () =>
      adminFetch<SalesReport>(
        `sales-report?${new URLSearchParams({ period, date: start })}`
      ),
    placeholderData: keepPreviousData,
    retry: false,
  })

  const chosen = data?.periods.at(-1)
  const before = data?.periods.at(-2)
  const notes = chosen && [
    chosen.total.delivery > 0 && `Includes ${money(chosen.total.delivery)} for delivery`,
    chosen.total.unpaid > 0 && `${money(chosen.total.unpaid)} not paid yet`,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div>
          <Heading>Sales reports</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {period === "week" ? "Weeks run from Sunday to Saturday." : "Days run by the time in Nepal."}
          </Text>
        </div>
        <Tabs value={period} onValueChange={(value) => go(value as Period, date)}>
          <Tabs.List>
            {PERIODS.map((p) => (
              <Tabs.Trigger key={p} value={p}>
                {NAMES[p].tab}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs>
        <div className="flex w-full flex-wrap items-center gap-2">
          <IconButton
            aria-label="Earlier"
            onClick={() => go(period, shiftPeriod(period, date, -1))}
          >
            <ChevronLeft />
          </IconButton>
          <Text weight="plus" className="min-w-40 text-center">
            {nameOf(period, { from: start, to: addDays(shiftPeriod(period, date, 1), -1) })}
          </Text>
          <IconButton
            aria-label="Later"
            disabled={isCurrent}
            onClick={() => go(period, shiftPeriod(period, date, 1))}
          >
            <ChevronRight />
          </IconButton>
          <Input
            type="date"
            size="small"
            aria-label="Go to a date"
            max={today}
            value={date}
            onChange={(event) => go(period, event.target.value || today)}
          />
          {!isCurrent && (
            <Button size="small" variant="secondary" onClick={() => go(period, today)}>
              {NAMES[period].current}
            </Button>
          )}
        </div>
      </Container>

      {error || !data || !chosen || !before ? (
        <Container className="px-4 py-4 sm:px-6">
          <Text size="small">{error ? error.message : "Loading…"}</Text>
        </Container>
      ) : !data.channels.length ? (
        <Container className="px-4 py-4 sm:px-6">
          <Text size="small">
            You have no channel yet. Ask an owner to give you access to one.
          </Text>
        </Container>
      ) : (
        <div className={`flex flex-col gap-y-3 ${isPlaceholderData ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile
              label="Sales amount"
              className="col-span-2 sm:col-span-1"
              value={money(chosen.total.amount)}
              before={`${money(before.total.amount)} the ${NAMES[data.period].before}`}
            >
              {notes!.map((note) => (
                <Text key={String(note)} size="small" className="text-ui-fg-subtle">
                  {note}
                </Text>
              ))}
            </Tile>
            <Tile
              label="Orders"
              value={count(chosen.total.orders)}
              before={`${count(before.total.orders)} the ${NAMES[data.period].before}`}
            >
              {chosen.canceled > 0 && (
                <Text size="small" className="text-ui-fg-subtle">
                  {`${count(chosen.canceled)} cancelled, not counted`}
                </Text>
              )}
            </Tile>
            <Tile
              label="Products sold"
              value={count(chosen.total.products)}
              before={`${count(before.total.products)} the ${NAMES[data.period].before}`}
            />
          </div>
          <ByChannel report={data} chosen={chosen} />
          <Trend
            report={data}
            onChoose={(day) => {
              go(data.period, day)
              document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" })
            }}
          />
          <Text size="small" className="text-ui-fg-subtle px-4 pb-4 sm:px-6">
            Every order counts on the day it was placed, paid or not. The amount is
            what the customer pays, with delivery, less refunds and returned items.
            Products are pieces, less returned ones. Cancelled orders and undone
            in-store sales are left out.
          </Text>
        </div>
      )}
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Sales reports",
  icon: ChartBar,
  rank: 2,
})

export default SalesReportsPage
