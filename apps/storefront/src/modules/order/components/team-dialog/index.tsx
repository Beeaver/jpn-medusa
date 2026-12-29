"use client"

import {
  countJerseys,
  CustomerTeamOrder,
  isSentBack,
  TeamConversation as Conversation,
} from "@lib/util/team"
import DetailsDialog from "@modules/order/components/details-dialog"
import PlayerTable from "@modules/order/components/player-table"
import JerseyHeading from "@modules/team/components/jersey-heading"
import TeamConversation from "@modules/team/components/team-conversation"
import { useTeamChat } from "@modules/team/hooks/use-team-chat"

const STATUS_TEXT = {
  submitted: "We have your list and check it before printing.",
  ready: "Your list is confirmed for printing.",
  printing: "Your jerseys are being printed.",
  done: "Your jerseys are printed.",
}

const formatCount = (count: number) =>
  count === 1 ? "1 jersey" : `${count} jerseys`

function getStatusText({ status, filled, jerseys }: CustomerTeamOrder) {
  if (status !== "collecting") return STATUS_TEXT[status]
  return filled
    ? `${filled} of ${countJerseys(
        jerseys
      )} jerseys have their details. Use the link we send you to fill in the rest.`
    : "The names, numbers and sizes are still to be filled in. We'll send you a link for them."
}

const isWaiting = (conversation: Conversation) =>
  !conversation.closed &&
  conversation.latest_version !== null &&
  !isSentBack(conversation)

function getDesignText(conversation: Conversation) {
  const { approved_version, latest_version } = conversation
  if (approved_version !== null) return "Design approved"
  if (isWaiting(conversation)) return "Your design is ready to check"
  return latest_version !== null && isSentBack(conversation)
    ? "You asked for design changes"
    : undefined
}

/** Who gets which jersey in a team, and the talk with the shop about it. */
export default function TeamDialog({
  team,
  orderId,
  isCanceled,
  defaultOpen,
}: {
  team: CustomerTeamOrder
  orderId: string
  isCanceled: boolean
  defaultOpen: boolean
}) {
  const chat = useTeamChat(team.id, orderId, team.conversation)
  const count = formatCount(countJerseys(team.jerseys))

  return (
    <DetailsDialog
      title={`Team order: ${team.team_name}`}
      summary={[count, !isCanceled && getDesignText(chat.conversation)]
        .filter(Boolean)
        .join(" · ")}
      needsAnswer={!isCanceled && isWaiting(chat.conversation)}
      description={isCanceled ? count : getStatusText(team)}
      defaultOpen={defaultOpen}
    >
      {team.jerseys.map((jersey) => {
        const players = team.players.filter(
          ({ product_id }) => product_id === jersey.product_id
        )

        return (
          <div key={jersey.product_id}>
            <JerseyHeading
              jersey={jersey}
              note={formatCount(jersey.quantity)}
            />
            {players.length > 0 && (
              <PlayerTable
                caption={jersey.title}
                rows={players.map((player) => ({
                  ...player,
                  size: jersey.sizes.find(
                    ({ variant_id }) => variant_id === player.variant_id
                  )?.title,
                }))}
              />
            )}
          </div>
        )
      })}
      <TeamConversation chat={chat} />
    </DetailsDialog>
  )
}
