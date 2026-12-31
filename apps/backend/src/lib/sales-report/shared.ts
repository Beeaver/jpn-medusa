/**
 * What the server and the admin page both use. Keep it free of imports: the
 * admin is a browser bundle, and server packages in it break every page.
 *
 * Dates are calendar days in Nepal, as 2026-12-28.
 */

export const PERIODS = ["day", "week", "month"] as const
export type Period = (typeof PERIODS)[number]

/** How many periods the report looks back, the chosen one included. */
export const PERIODS_SHOWN: Record<Period, number> = { day: 14, week: 12, month: 12 }

export type Figures = {
  orders: number
  /** Pieces, less returned ones. */
  products: number
  /** Order totals with delivery, less refunds and returns. */
  amount: number
  /** Part of the amount. */
  delivery: number
  /** Part of the amount that customers still have to pay. */
  unpaid: number
}

export type ChannelFigures = Figures & {
  channel_id: string
  /** The part recorded on the In-store sale page. */
  in_store: Figures
}

export type PeriodFigures = {
  /** First and last day. */
  from: string
  to: string
  total: Figures
  /** One entry per channel of the report, in the same order. */
  channels: ChannelFigures[]
  /** Cancelled orders and undone in-store sales, in none of the figures. */
  canceled: number
}

export type SalesReport = {
  period: Period
  channels: { id: string; name: string }[]
  /** Oldest first. The last one is the chosen period. */
  periods: PeriodFigures[]
}

const DAY = 86_400_000
const toDate = (day: string) => new Date(`${day}T00:00:00Z`)
const toDay = (date: Date) => date.toISOString().slice(0, 10)

export const addDays = (day: string, days: number) =>
  toDay(new Date(toDate(day).getTime() + days * DAY))

/** The first day of the period a day is in. Weeks start on Sunday. */
export function startOf(period: Period, day: string): string {
  if (period === "month") {
    return `${day.slice(0, 7)}-01`
  }
  return period === "week" ? addDays(day, -toDate(day).getUTCDay()) : day
}

/** The first day of the period `count` periods away. */
export function shiftPeriod(period: Period, day: string, count: number): string {
  const start = startOf(period, day)
  if (period !== "month") {
    return addDays(start, count * (period === "week" ? 7 : 1))
  }
  const date = toDate(start)
  date.setUTCMonth(date.getUTCMonth() + count)
  return toDay(date)
}

export const endOf = (period: Period, day: string) =>
  addDays(shiftPeriod(period, day, 1), -1)
