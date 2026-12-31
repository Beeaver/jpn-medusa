import { Text } from "@medusajs/ui"
import { useState } from "react"
import type { PeriodFigures, SalesReport } from "../../lib/sales-report/shared"
import { money } from "../lib/in-store-sales"

/** Checked for colour-blind readers, in both of the admin's themes. */
const COLORS = `
  .sales-chart { --c0: #257de0; --c1: #f47230; --c2: #00b894; --c3: #8a8a8a }
  .dark .sales-chart { --c0: #338ced; --c1: #e76624; --c2: #00a888; --c3: #8f8f8f }`
const colorOf = (index: number) => `var(--c${Math.min(index, 3)})`
const HEIGHT = 160

/** A round number at or above the largest bar. */
function topOf(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(Math.max(max, 1)))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((n) => n * unit).find((n) => n >= max)!
}

const compact = (amount: number) =>
  amount.toLocaleString("en-US", { notation: "compact" })

const Swatch = ({ index }: { index: number }) => (
  <span
    className="inline-block size-2.5 shrink-0 rounded-sm"
    style={{ background: colorOf(index) }}
  />
)

/** Sales amounts per period, stacked by channel. A bar opens its period. */
export const SalesChart = ({
  report,
  tick,
  label,
  onChoose,
}: {
  report: SalesReport
  tick: (from: string) => string
  label: (period: PeriodFigures) => string
  onChoose: (from: string) => void
}) => {
  const { channels, periods } = report
  const [active, setActive] = useState<string>()
  const top = topOf(Math.max(...periods.map((p) => p.total.amount)))
  const shown = periods.find((p) => p.from === active) ?? periods.at(-1)!

  return (
    <div className="sales-chart px-4 py-4 sm:px-6">
      <style>{COLORS}</style>
      {/* Also the legend. Its height stays the same while pointing at bars. */}
      <div className="mb-4 flex flex-wrap items-baseline gap-x-5 gap-y-1" aria-live="polite">
        <Text size="small" weight="plus">{`${label(shown)}: ${money(shown.total.amount)}`}</Text>
        {channels.length > 1 &&
          channels.map((channel, index) => (
            <Text key={channel.id} size="small" className="text-ui-fg-subtle flex items-center gap-1.5">
              <Swatch index={index} />
              {`${channel.name} ${money(shown.channels[index].amount)}`}
            </Text>
          ))}
      </div>
      <div className="flex gap-2">
        <div
          className="text-ui-fg-muted txt-compact-xsmall relative w-9 shrink-0 text-right"
          style={{ height: HEIGHT }}
        >
          {[0, 0.5, 1].map((part) => (
            <span
              key={part}
              className="absolute right-0 translate-y-1/2"
              style={{ bottom: part * HEIGHT }}
            >
              {compact(top * part)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {[0, 0.5, 1].map((part) => (
            <div
              key={part}
              className="border-ui-border-base absolute inset-x-0 border-t"
              style={{ top: HEIGHT - part * HEIGHT }}
            />
          ))}
          <div className="relative flex">
            {periods.map((period, at) => (
              <button
                key={period.from}
                type="button"
                aria-label={`${label(period)}: ${money(period.total.amount)}. Open`}
                className="min-w-0 flex-1 cursor-pointer outline-none"
                onClick={() => onChoose(period.from)}
                onPointerEnter={() => setActive(period.from)}
                onPointerLeave={() => setActive(undefined)}
                onFocus={() => setActive(period.from)}
                onBlur={() => setActive(undefined)}
              >
                <div
                  className={`mx-auto flex w-3/5 max-w-6 flex-col-reverse gap-0.5 transition-opacity ${
                    active && active !== period.from ? "opacity-60" : ""
                  }`}
                  style={{ height: HEIGHT }}
                >
                  {period.channels.map((channel, index) =>
                    channel.amount > 0 ? (
                      <div
                        key={channel.channel_id}
                        className="w-full last:rounded-t"
                        style={{
                          height: Math.max(2, (channel.amount / top) * HEIGHT - 2),
                          background: colorOf(index),
                        }}
                      />
                    ) : null
                  )}
                </div>
                <span
                  className={`txt-compact-xsmall mt-1.5 block whitespace-nowrap ${
                    at === periods.length - 1
                      ? "text-ui-fg-base font-medium"
                      : "text-ui-fg-muted"
                  } ${(periods.length - 1 - at) % 2 ? "invisible sm:visible" : ""}`}
                >
                  <span className="-mx-4">{tick(period.from)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
