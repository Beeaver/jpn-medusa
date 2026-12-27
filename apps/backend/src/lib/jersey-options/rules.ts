/// <reference lib="es2022.intl" />
import { z } from "@medusajs/framework/zod"
import { invalid, PRINTABLE } from "../team-orders/rules"

/** What fits on the back of one jersey, in letters as people count them. */
const MAX_PRINT_NAME = 12

/** One Nepali letter with its signs can be several characters. */
const countLetters = (text: string) =>
  [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].length

export type PrintSettings = {
  print_charge: number | null
  print_note: string | null
}

export type Measurement = { label: string; help: string }
export type SizeRow = { size: string; values: string[] }
export type SizeGuide = {
  id: string
  name: string
  measurements: Measurement[]
  rows: SizeRow[]
  note: string | null
  is_default: boolean
}

export type JerseyProductOptions = {
  personalise: boolean
  size_guide_id: string | null
}

export const PersonalisedItemInput = z
  .object({
    cart_id: z.string().min(1),
    variant_id: z.string().min(1),
    quantity: z.number().int().min(1).max(99),
    name: z
      .string()
      .trim()
      .max(100)
      .regex(PRINTABLE)
      .refine((name) => countLetters(name) <= MAX_PRINT_NAME),
    number: z.string().trim().regex(/^\d{0,2}$/),
  })
  .strict()
export type PersonalisedItemInput = z.infer<typeof PersonalisedItemInput>

const text = (max: number) => z.string().trim().max(max)

export const SizeGuideInput = z
  .object({
    name: text(60).min(1),
    measurements: z
      .array(z.object({ label: text(30).min(1), help: text(200) }).strict())
      .min(1)
      .max(5),
    rows: z
      .array(
        z.object({ size: text(20).min(1), values: z.array(text(20)) }).strict()
      )
      .min(1)
      .max(30),
    note: text(300).nullable(),
    is_default: z.boolean(),
  })
  .strict()
export type SizeGuideInput = z.infer<typeof SizeGuideInput>

/** Refuses a table with gaps, which a customer would read as a mistake. */
export function checkSizeGuide({ measurements, rows }: SizeGuideInput) {
  const seen = new Set<string>()
  for (const { size, values } of rows) {
    const key = size.toLowerCase()
    if (seen.has(key)) {
      throw invalid(`Size ${size} is in the table twice`)
    }
    seen.add(key)
    if (values.length !== measurements.length || values.some((v) => !v)) {
      throw invalid(`Size ${size}: fill in every measurement`)
    }
  }
}

/** Whether a guide says anything about the sizes a product comes in. */
export const coversSizes = (guide: Pick<SizeGuide, "rows">, sizes: string[]) => {
  const known = new Set(guide.rows.map((row) => row.size.toLowerCase()))
  return sizes.some((size) => known.has(size.trim().toLowerCase()))
}
