/** Pure conversions from Saleor values to Medusa values. */
import { createHash } from "crypto"
import { isValidHandle, toHandle } from "@medusajs/framework/utils"

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] !== "#") {
        return ENTITIES[code.toLowerCase()] ?? match
      }
      const point =
        code[1]?.toLowerCase() === "x"
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match
    })
    .trim()
}

function listItems(items: unknown, depth = 0): string[] {
  if (!Array.isArray(items)) {
    return []
  }
  return items.flatMap((item) => {
    const content = typeof item === "string" ? item : item?.content
    const line = htmlToText(String(content ?? ""))
    return [
      ...(line ? [`${"  ".repeat(depth)}• ${line}`] : []),
      ...listItems(typeof item === "string" ? [] : item?.items, depth + 1),
    ]
  })
}

/** Saleor stores rich text as EditorJS blocks; Medusa descriptions are plain text. */
export function richTextToPlain(value: unknown): string {
  let doc = value as any
  if (typeof value === "string") {
    try {
      doc = JSON.parse(value)
    } catch {
      return htmlToText(value)
    }
  }
  if (!doc || !Array.isArray(doc.blocks)) {
    return ""
  }
  return doc.blocks
    .map((block: any) =>
      block?.type === "list"
        ? listItems(block.data?.items).join("\n")
        : htmlToText(String(block?.data?.text ?? ""))
    )
    .filter(Boolean)
    .join("\n\n")
}

/** "arg full 1" -> "ARG-FULL-1" */
export function cleanSku(sku: string | null | undefined): string | undefined {
  const cleaned = (sku ?? "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
  return cleaned || undefined
}

/** Gives every SKU a unique cleaned form. Pass SKUs in a stable order. */
export function assignSkus(
  variants: { id: string; sku: string | null }[]
): { skus: Map<string, string | undefined>; duplicates: number } {
  const taken = new Set<string>()
  const skus = new Map<string, string | undefined>()
  let duplicates = 0
  for (const variant of variants) {
    const base = cleanSku(variant.sku)
    if (!base) {
      skus.set(variant.id, undefined)
      continue
    }
    let sku = base
    for (let n = 2; taken.has(sku); n++) {
      sku = `${base}-${n}`
    }
    if (sku !== base) {
      duplicates++
    }
    taken.add(sku)
    skus.set(variant.id, sku)
  }
  return { skus, duplicates }
}

/** Option values must be unique within a product, and cannot be empty. */
export function sizeValues(
  variants: { id: string; name: string | null }[]
): { sizes: Map<string, string>; renamed: number } {
  const taken = new Set<string>()
  const sizes = new Map<string, string>()
  let renamed = 0
  variants.forEach((variant, index) => {
    const name = (variant.name ?? "").replace(/\s+/g, " ").trim()
    const base =
      name || (variants.length === 1 ? "One size" : `Option ${index + 1}`)
    let size = base
    for (let n = 2; taken.has(size.toLowerCase()); n++) {
      size = `${base} (${n})`
    }
    if (size !== base) {
      renamed++
    }
    taken.add(size.toLowerCase())
    sizes.set(variant.id, size)
  })
  return { sizes, renamed }
}

/** Saleor slugs are kept, so URLs stay the same, unless Medusa rejects them. */
export function handleFromSlug(slug: string): string {
  return isValidHandle(slug) ? slug : toHandle(slug)
}

export type ChannelTarget = { slug: string; currency: string; regionId: string }

export type PriceInput = {
  amount: number
  currency_code: string
  rules?: { region_id: string }
}

/**
 * Medusa prices a variant by currency and region, Saleor by channel. The first
 * channel (the default one) sets the currency price; another region in the same
 * currency gets its own price. Channels that share a region cannot differ, so
 * those are returned as conflicts and the first channel's price is used.
 */
export function buildPrices(
  listings: { channel: string; amount: number | null }[],
  targets: ChannelTarget[]
): { prices: PriceInput[]; conflicts: string[] } {
  const byCurrency = new Map<string, { amount: number; regionId: string }>()
  const byRegion = new Map<string, number>()
  const prices: PriceInput[] = []
  const conflicts: string[] = []

  for (const target of targets) {
    const amount = listings.find((l) => l.channel === target.slug)?.amount
    // Staff left some sizes at 0, which would give them away.
    if (!amount) {
      continue
    }
    const first = byCurrency.get(target.currency)
    if (!first) {
      byCurrency.set(target.currency, { amount, regionId: target.regionId })
      byRegion.set(target.regionId, amount)
      prices.push({ amount, currency_code: target.currency })
      continue
    }
    const inRegion = byRegion.get(target.regionId)
    if (inRegion !== undefined) {
      if (inRegion !== amount) {
        conflicts.push(target.slug)
      }
      continue
    }
    byRegion.set(target.regionId, amount)
    if (amount !== first.amount) {
      prices.push({
        amount,
        currency_code: target.currency,
        rules: { region_id: target.regionId },
      })
    }
  }
  return { prices, conflicts }
}

/** Listed now: published, and its publication date (if any) has passed. */
export function isListed(
  listing: { isPublished: boolean; publishedAt: Date | string | null },
  now = new Date()
): boolean {
  return (
    listing.isPublished &&
    (!listing.publishedAt || new Date(listing.publishedAt) <= now)
  )
}

export function orderStatus(saleorStatus: string): "pending" | "completed" | "canceled" {
  switch (saleorStatus) {
    case "canceled":
      return "canceled"
    case "fulfilled":
    case "returned":
    case "partially_returned":
      return "completed"
    default:
      return "pending"
  }
}

/** Joins an image path to the media address, escaping spaces and the like. */
export function mediaUrl(base: string, path: string): string {
  const escaped = path
    .replace(/^\/+/, "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")
  return `${base.replace(/\/+$/, "")}/${escaped}`
}

/** Fingerprint of a value, whatever the order of its keys. */
export function fingerprint(value: unknown): string {
  const stable = (v: any): any => {
    if (Array.isArray(v)) {
      return v.map(stable)
    }
    if (v && typeof v === "object" && !(v instanceof Date)) {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .filter((k) => v[k] !== undefined)
          .map((k) => [k, stable(v[k])])
      )
    }
    return v
  }
  return createHash("sha256").update(JSON.stringify(stable(value))).digest("hex")
}

export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

/** What to add and remove so that `saved` holds the same items as `wanted`. */
export function sameItems<W, S extends W>(
  wanted: W[],
  saved: S[],
  keyOf: (item: W) => string
): { added: W[]; removed: S[] } {
  const left = new Map<string, S[]>()
  saved.forEach((item) => left.set(keyOf(item), [...(left.get(keyOf(item)) ?? []), item]))
  const added = wanted.filter((item) => !left.get(keyOf(item))?.shift())
  return { added, removed: [...left.values()].flat() }
}
