import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"

export const JERSEY_ROLES = ["player", "goalkeeper"] as const
export type JerseyRole = (typeof JERSEY_ROLES)[number]

/**
 * collecting: ordered by quantity, the team's details are still coming in
 * submitted:  the details are complete and wait for the shop to confirm them
 * ready:      sizes are on the order, ready to print
 */
export const TEAM_STATUSES = [
  "collecting",
  "submitted",
  "ready",
  "printing",
  "done",
] as const
export type TeamStatus = (typeof TEAM_STATUSES)[number]

/** Statuses the shop sets by hand. The others follow from the details. */
export const PRODUCTION_STATUSES = ["ready", "printing", "done"] as const

export type TeamJersey = {
  product_id: string
  title: string
  thumbnail: string | null
  role: JerseyRole
  quantity: number
}

export type TeamPlayer = {
  product_id: string
  /** The size. Null until it is known. */
  variant_id: string | null
  name: string
  /** Text, because 07 and 7 are different on a jersey. */
  number: string
  quantity: number
}

export type TeamPricing = {
  min_quantity: number | null
  printing_charge: number | null
  discount_percent: number | null
  discount_from: number | null
}

export const NO_PRICING: TeamPricing = {
  min_quantity: null,
  printing_charge: null,
  discount_percent: null,
  discount_from: null,
}

export const MAX_JERSEYS = 200
export const MAX_NAME = 20
export const LINK_DAYS = 14

/**
 * Letters of any script, so names can be in Nepali. That needs the two
 * invisible joiners as well.
 */
export const PRINTABLE = /^[\p{L}\p{M}\p{N}\u200c\u200d .'’&-]*$/u

const quantity = z.number().int().min(1).max(MAX_JERSEYS)

export const PlayerInput = z
  .object({
    product_id: z.string().min(1),
    variant_id: z.string().min(1).nullable(),
    name: z.string().trim().max(MAX_NAME).regex(PRINTABLE),
    number: z.string().trim().regex(/^\d{0,3}$/),
    quantity,
  })
  .strict()

export const PlayersInput = z.array(PlayerInput).max(MAX_JERSEYS)

export const TeamOrderInput = z
  .object({
    cart_id: z.string().min(1),
    /** The team order in the same cart that this one takes the place of. */
    replaces: z.string().min(1).optional(),
    team_name: z.string().trim().min(1).max(60),
    jerseys: z
      .array(z.object({ product_id: z.string().min(1), quantity }).strict())
      .min(1)
      .max(10),
    /** Left out when the team orders by quantity and sends details later. */
    players: PlayersInput.optional(),
  })
  .strict()
export type TeamOrderInput = z.infer<typeof TeamOrderInput>

/**
 * message:  a line of text
 * design:   pictures from the shop, as a new version
 * changes:  the customer sent the design back
 * approval: the customer accepted the design, which locks it
 * reopened: the shop undid that
 */
export const ENTRY_KINDS = [
  "message",
  "design",
  "changes",
  "approval",
  "reopened",
] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]

/** An approved design goes with its list, so a complete list is locked too. */
export const isListLocked = (teamOrder: {
  approved_version: number | null
  status: TeamStatus
}) => teamOrder.approved_version !== null && teamOrder.status !== "collecting"

export const invalid = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)

/** Parses a request, naming the player a problem is about. */
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (result.success) {
    return result.data
  }
  const { path } = result.error.issues[0]
  const at = path.indexOf("players")
  const index = path[at + 1]
  throw invalid(
    at >= 0 && typeof index === "number"
      ? `Player ${index + 1}: check the ${path[at + 2] === "variant_id" ? "size" : String(path[at + 2])}`
      : `Check the ${path.join(" ") || "details"}`
  )
}

export const countJerseys = (rows: { quantity: number }[]) =>
  rows.reduce((sum, row) => sum + row.quantity, 0)

/** A row that can be printed: a size, and a name or a number. */
export const isFilled = (player: TeamPlayer) =>
  !!player.variant_id && !!(player.name || player.number)

/** How many of the ordered jerseys have their details. */
export const countFilled = (players: TeamPlayer[]) =>
  countJerseys(players.filter(isFilled))

/**
 * Checks the players against the jerseys that were ordered.
 * @param sizes variant ids by product id
 * @param complete every jersey needs its details, not just the ones given
 */
export function checkPlayers(
  players: TeamPlayer[],
  jerseys: Pick<TeamJersey, "product_id" | "quantity" | "title">[],
  sizes: Map<string, Set<string>>,
  complete: boolean
) {
  players.forEach((player, index) => {
    const variants = sizes.get(player.product_id)
    if (!variants || !jerseys.some((j) => j.product_id === player.product_id)) {
      throw invalid(`Player ${index + 1}: this jersey is not in the order`)
    }
    if (player.variant_id && !variants.has(player.variant_id)) {
      throw invalid(`Player ${index + 1}: this size does not exist`)
    }
    if (complete && !isFilled(player)) {
      throw invalid(`Player ${index + 1}: add a size, and a name or a number`)
    }
  })
  for (const jersey of jerseys) {
    const given = countJerseys(
      players.filter((p) => p.product_id === jersey.product_id)
    )
    if (given > jersey.quantity || (complete && given < jersey.quantity)) {
      throw invalid(
        `${jersey.title}: ${jersey.quantity} ordered, but the list has ${given}`
      )
    }
  }
}

/** Jerseys per size, in the order the sizes first appear. */
export function countSizes(players: TeamPlayer[]) {
  const sizes = new Map<string, { product_id: string; quantity: number }>()
  for (const { variant_id, product_id, quantity } of players) {
    if (variant_id) {
      const size = sizes.get(variant_id) ?? { product_id, quantity: 0 }
      size.quantity += quantity
      sizes.set(variant_id, size)
    }
  }
  return sizes
}

/** What one jersey costs in a team order. The storefront shows the same sum. */
export function teamUnitPrice(
  price: number,
  total: number,
  pricing: TeamPricing
) {
  const discount =
    pricing.discount_percent && total >= (pricing.discount_from ?? 1)
      ? pricing.discount_percent
      : 0
  return (
    Math.round(price * (100 - discount)) / 100 + (pricing.printing_charge ?? 0)
  )
}
