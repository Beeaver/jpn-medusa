import { StatusBadge } from "@medusajs/ui"
import type { DesignState, TeamOrderDetail } from "../../lib/team-orders/orders"
import type { TeamPlayer, TeamStatus } from "../../lib/team-orders/rules"

export const STATUS_LABELS: Record<TeamStatus, string> = {
  collecting: "Waiting for details",
  submitted: "Check details",
  ready: "Ready to print",
  printing: "Printing",
  done: "Done",
}

const STATUS_COLORS = {
  collecting: "orange",
  submitted: "blue",
  ready: "purple",
  printing: "purple",
  done: "green",
} as const

export const TeamStatusBadge = ({
  status,
  canceled,
}: {
  status: TeamStatus
  canceled: boolean
}) =>
  canceled ? (
    <StatusBadge color="red">Order cancelled</StatusBadge>
  ) : (
    <StatusBadge color={STATUS_COLORS[status]}>
      {STATUS_LABELS[status]}
    </StatusBadge>
  )

const DESIGN_LABELS: Record<DesignState, string> = {
  approved: "Approved",
  changes: "Changes asked",
  message: "New message",
  waiting: "With customer",
}

const DESIGN_COLORS = {
  approved: "green",
  changes: "red",
  message: "blue",
  waiting: "grey",
} as const

/** Whose turn it is in the conversation about the design. */
export const DesignBadge = ({ design }: { design: DesignState | null }) =>
  design && (
    <StatusBadge color={DESIGN_COLORS[design]}>
      {DESIGN_LABELS[design]}
    </StatusBadge>
  )

export const jerseyLabel = (jersey: { title: string; role: string }) =>
  jersey.role === "goalkeeper" ? `${jersey.title} (goalkeeper)` : jersey.title

export const sizeLabel = (team: TeamOrderDetail, player: TeamPlayer) =>
  team.jerseys
    .find((j) => j.product_id === player.product_id)
    ?.sizes.find((s) => s.variant_id === player.variant_id)?.title ?? ""

/** Quoted, and never read as a formula by a spreadsheet. */
const csvCell = (value: string | number) => {
  const text = String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

/** The list for the printer, one row per player. */
export function downloadPlayers(team: TeamOrderDetail) {
  const rows = [
    ["Jersey", "Name", "Number", "Size", "Quantity"],
    ...team.players.map((player) => {
      const jersey = team.jerseys.find((j) => j.product_id === player.product_id)
      return [
        jersey ? jerseyLabel(jersey) : "",
        player.name,
        player.number,
        sizeLabel(team, player),
        player.quantity,
      ]
    }),
  ]
  // The mark at the start makes Excel read Nepali names correctly.
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `order-${team.order.display_id}-${team.team_name.replace(/[^\p{L}\p{N}]+/gu, "-")}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** The back of a jersey. Shows the text, not the real print or colours. */
export const JerseyBack = ({ name, number }: { name: string; number: string }) => (
  <svg
    viewBox="0 0 120 120"
    role="img"
    aria-label={`Name ${name || "none"}, number ${number || "none"}`}
    className="w-full"
  >
    <path
      d="M40 10c8 8 32 8 40 0l30 14-9 25-12-5v66H31V44l-12 5-9-25z"
      className="fill-ui-bg-subtle stroke-ui-border-strong"
      strokeLinejoin="round"
    />
    <text
      x="60"
      y="40"
      textAnchor="middle"
      className="fill-ui-fg-base font-medium"
      fontSize={name.length > 12 ? 7 : 9}
      {...(name.length > 8 && { textLength: 50, lengthAdjust: "spacingAndGlyphs" })}
    >
      {name.toUpperCase()}
    </text>
    <text
      x="60"
      y="82"
      textAnchor="middle"
      className="fill-ui-fg-base font-medium"
      fontSize={number.length > 2 ? 24 : 34}
    >
      {number}
    </text>
  </svg>
)
