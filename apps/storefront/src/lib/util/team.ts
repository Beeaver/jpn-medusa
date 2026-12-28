import { HttpTypes } from "@medusajs/types"
import { getDisplayPrice, getTrackedStock, sortVariants } from "./xsite"

/** Team orders: shapes from the backend's /store/team-* routes, and helpers. */

export type JerseyRole = "player" | "goalkeeper"

export type TeamPlayer = {
  product_id: string
  variant_id: string | null
  name: string
  number: string
  quantity: number
}

export type TeamPricing = {
  min_quantity: number | null
  printing_charge: number | null
  discount_percent: number | null
  discount_from: number | null
}

export type TeamSetup = {
  /** Role by product id. */
  products: Record<string, JerseyRole>
  pricing: TeamPricing
}

export type TeamSize = {
  variant_id: string
  title: string
  /** Left out where no price is shown, as on the team's link. */
  price?: number
  stock?: number
}

export type TeamJersey = {
  product_id: string
  title: string
  thumbnail: string | null
  role: JerseyRole
  sizes: TeamSize[]
}

/** A team order that is still in the bag. */
export type BagTeamOrder = {
  id: string
  team_name: string
  sizes_on_order: boolean
  jerseys: (Omit<TeamJersey, "sizes"> & { quantity: number })[]
  players: TeamPlayer[]
}

export type TeamEntry = {
  id: string
  author: "shop" | "customer"
  kind: "message" | "design" | "changes" | "approval" | "reopened"
  text: string | null
  images: string[]
  version: number | null
  created_at: string
}

/** What the shop and the customer said about the design. */
export type TeamConversation = {
  entries: TeamEntry[]
  latest_version: number | null
  approved_version: number | null
  /** Nothing can be added. */
  closed: boolean
  list_locked: boolean
}

/** Sent back by the customer already, so the next step is the shop's. */
export const isSentBack = ({ entries, latest_version }: TeamConversation) =>
  entries.some(
    ({ kind, version }) => kind === "changes" && version === latest_version
  )

export type TeamAnswer =
  | { kind: "message"; text: string }
  | { kind: "changes"; text: string; version: number }
  | { kind: "approval"; version: number }

export const MAX_TEXT = 2000

/** A team order in the signed-in customer's own order. */
export type CustomerTeamOrder = {
  id: string
  team_name: string
  status: "collecting" | "submitted" | "ready" | "printing" | "done"
  /** Jerseys that have all their details. */
  filled: number
  jerseys: (TeamJersey & { quantity: number })[]
  players: TeamPlayer[]
  conversation: TeamConversation
}

/** What the team sees behind its link. */
export type TeamLink = {
  team_name: string
  order_number: number
  expires_at: string
  submitted: boolean
  /** The design is approved, so the list is read-only. */
  locked: boolean
  revision: number
  jerseys: (TeamJersey & { quantity: number })[]
  players: TeamPlayer[]
}

export const MAX_JERSEYS = 200
export const MAX_NAME = 20

/** A player being typed in. `key` keeps the row's fields in place. */
export type PlayerRow = TeamPlayer & { key: string }

export const newRow = (
  product_id: string,
  values: Partial<TeamPlayer> = {}
): PlayerRow => ({
  product_id,
  variant_id: null,
  name: "",
  number: "",
  quantity: 1,
  ...values,
  key: Math.random().toString(36).slice(2),
})

export const isBlank = (row: TeamPlayer) =>
  !row.name.trim() && !row.number && !row.variant_id

/** Without the empty rows, as the backend takes them. */
export const toPlayers = (rows: PlayerRow[]): TeamPlayer[] =>
  rows
    .filter((row) => !isBlank(row))
    .map(({ product_id, variant_id, name, number, quantity }) => ({
      product_id,
      variant_id,
      name: name.trim(),
      number,
      quantity,
    }))

export const countJerseys = (rows: { quantity: number }[]) =>
  rows.reduce((sum, row) => sum + (row.quantity || 0), 0)

/** Anything but letters of any script (names can be in Nepali), digits and .'’&- */
const NOT_PRINTABLE = new RegExp("[^\\p{L}\\p{M}\\p{N} .'’&-]", "gu")

export const cleanName = (value: string) =>
  value.replace(NOT_PRINTABLE, "").slice(0, MAX_NAME)

export const cleanNumber = (value: string) =>
  value.replace(/\D/g, "").slice(0, 3)

/**
 * Rows copied from a spreadsheet: name, number, size and quantity. Undefined
 * for ordinary text, which should paste as usual.
 */
export function parsePastedPlayers(
  text: string,
  jersey: TeamJersey
): PlayerRow[] | undefined {
  if (!/[\t\n]/.test(text.trim())) {
    return
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean))
    .slice(0, MAX_JERSEYS)
    .map(([name = "", number = "", size = "", quantity = ""]) =>
      newRow(jersey.product_id, {
        name: cleanName(name),
        number: cleanNumber(number),
        variant_id:
          jersey.sizes.find((s) => s.title.toLowerCase() === size.toLowerCase())
            ?.variant_id ?? null,
        quantity: Math.min(Math.max(1, parseInt(quantity) || 1), MAX_JERSEYS),
      })
    )
}

/** Numbers used by more than one player. Allowed, but often a mistake. */
export function findSharedNumbers(players: TeamPlayer[]) {
  const seen = new Map<string, number>()
  players.forEach(({ number }) => {
    if (number) seen.set(number, (seen.get(number) ?? 0) + 1)
  })
  return Array.from(seen).flatMap(([number, count]) =>
    count > 1 ? [number] : []
  )
}

/** Same sum as teamUnitPrice in the backend, which sets the real price. */
export function teamUnitPrice(
  price: number,
  total: number,
  { discount_percent, discount_from, printing_charge }: TeamPricing
) {
  const discount =
    discount_percent && total >= (discount_from ?? 1) ? discount_percent : 0
  return Math.round(price * (100 - discount)) / 100 + (printing_charge ?? 0)
}

export function toTeamJersey(
  product: HttpTypes.StoreProduct,
  role: JerseyRole
): TeamJersey {
  return {
    product_id: product.id,
    title: product.title,
    thumbnail: product.thumbnail,
    role,
    sizes: sortVariants(product.variants ?? []).flatMap((variant) => {
      const price = getDisplayPrice(product, variant.id)
      return price
        ? [
            {
              variant_id: variant.id,
              title: variant.title || variant.sku || "",
              price: price.price,
              stock: getTrackedStock(variant),
            },
          ]
        : []
    }),
  }
}

/** Without sizes there has to be one price for all of them. */
export const hasOnePrice = (jersey: TeamJersey) =>
  new Set(jersey.sizes.map((size) => size.price)).size === 1

type Line = { metadata?: Record<string, unknown> | null }

export const getTeamOrderId = (item?: Line) =>
  item?.metadata?.team_order_id as string | undefined

export const getTeamName = (item?: Line) =>
  item?.metadata?.team_name as string | undefined
