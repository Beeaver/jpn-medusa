import type { Pdp1Extra } from "@xsite/ui-pdp1"
import { cleanName, cleanNumber } from "./team"

/** Size guide and printing: shapes from /store/jersey-options, and helpers. */

export type JerseyPrint = { name: string; number: string }

export type SizeGuide = {
  name: string
  measurements: { label: string; help: string }[]
  /** In centimetres, one value per measurement. */
  rows: { size: string; values: string[] }[]
  note: string | null
}

export type JerseyOptions = {
  /** Null when this product isn't sold with a name and number. */
  print: { charge: number; note: string | null } | null
  size_guide: SizeGuide | null
}

/** The backend refuses more than this. */
export const MAX_PRINT_NAME = 12
const MAX_PRINT_NUMBER = 2

export const cleanPrintName = (value: string) =>
  cleanName(value).slice(0, MAX_PRINT_NAME)

export const cleanPrintNumber = (value: string) =>
  cleanNumber(value).slice(0, MAX_PRINT_NUMBER)

/**
 * @xsite/common 2.3.1 limits a dialog to half the screen without scrolling.
 * To be removed with UI Builder request 45.
 */
export const DIALOG_FIT =
  "bottom-auto max-h-[calc(100dvh-2rem)] overflow-y-auto"

/** In the shape of the xsite product page. */
export const toPdpSizeGuide = ({
  name,
  measurements,
  rows,
  note,
}: SizeGuide): Pdp1Extra["sizeGuide"] & { className: string } => ({
  // The package's close icon is white on white.
  className: `${DIALOG_FIT} max-w-[calc(100%-2rem)] [&>button]:text-foreground`,
  eyebrow: name,
  columns: ["Size", ...measurements.map(({ label }) => `${label} (cm)`)],
  rows: rows.map(({ size, values }) => [size, ...values]),
  note:
    [
      ...measurements.flatMap(({ label, help }) =>
        help ? `${label}: ${help.replace(/[.\s]+$/, "")}.` : []
      ),
      note,
    ]
      .filter(Boolean)
      .join(" ") || undefined,
})

/** "ASHA 07" for a jersey in a bag or order that has a print. */
export function getPrintText(item?: {
  metadata?: Record<string, unknown> | null
}) {
  const print = item?.metadata?.personalisation as JerseyPrint | undefined
  return print
    ? [print.name.toUpperCase(), print.number].filter(Boolean).join(" ")
    : undefined
}
