import type { JerseyPrint, Pdp1Extra } from "@xsite/ui-pdp1"

/** Size guide and printing: shapes from /store/jersey-options, and helpers. */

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

/** What fits on a jersey. The backend refuses more. */
export const PRINT_LIMITS = { maxNameLength: 12, maxNumberLength: 2 }

const sameSize = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * In the shape of the xsite product page, which finds a row's size by its
 * exact label. The shop may have typed it differently.
 */
export const toPdpSizeGuide = (
  { name, measurements, rows, note }: SizeGuide,
  sizes: string[]
): Pdp1Extra["sizeGuide"] => ({
  title: "Size guide",
  eyebrow: name,
  columns: ["Size", ...measurements.map(({ label }) => label)],
  rows: rows.map(({ size, values }) => [
    sizes.find((label) => sameSize(label, size)) ?? size,
    ...values,
  ]),
  units: true,
  help: measurements.flatMap(({ label, help }) =>
    help ? { label, text: help } : []
  ),
  note: note ?? undefined,
  closeLabel: "Close",
})

type Printable = { metadata?: Record<string, unknown> | null }

/** The name and number on a jersey in a bag or order. */
export const getPrint = (item?: Printable) =>
  item?.metadata?.personalisation as JerseyPrint | undefined

/** "ASHA 07" for a jersey in a bag or order that has a print. */
export function getPrintText(item?: Printable) {
  const print = getPrint(item)
  return print
    ? [print.name.toUpperCase(), print.number].filter(Boolean).join(" ")
    : undefined
}
