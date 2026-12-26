import { countJerseys, CustomerTeamOrder, getTeamOrderId } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import { Heading, Text } from "@modules/common/components/ui"
import TeamConversation from "@modules/team/components/team-conversation"
import JerseyHeading from "@modules/team/components/jersey-heading"

const STATUS_TEXT = {
  submitted: "We have your list and check it before printing.",
  ready: "Your list is confirmed for printing.",
  printing: "Your jerseys are being printed.",
  done: "Your jerseys are printed.",
}

function getStatusText({ status, filled, jerseys }: CustomerTeamOrder) {
  if (status !== "collecting") return STATUS_TEXT[status]
  return filled
    ? `${filled} of ${countJerseys(
        jerseys
      )} jerseys have their details. Use the link we send you to fill in the rest.`
    : "The names, numbers and sizes are still to be filled in. We'll send you a link for them."
}

/** Who gets which jersey, for each team in the customer's order. */
export default function TeamDetails({
  order,
  teams,
}: {
  order: HttpTypes.StoreOrder
  /** Undefined when they couldn't be loaded. */
  teams?: CustomerTeamOrder[]
}) {
  if (!teams) {
    return order.items?.some(getTeamOrderId) ? (
      <Text role="alert">
        We couldn&apos;t load the team&apos;s names and numbers. Please reload
        the page.
      </Text>
    ) : null
  }

  return teams.map((team) => (
    <section
      key={team.id}
      aria-label={`Team order: ${team.team_name}`}
      className="flex flex-col gap-4 py-4"
      data-testid="team-details"
    >
      <div>
        <Heading level="h2" className="text-xl">
          {team.team_name}
        </Heading>
        {order.status !== "canceled" && (
          <Text className="mt-1 text-ui-fg-subtle">{getStatusText(team)}</Text>
        )}
      </div>
      {team.jerseys.map((jersey) => {
        const players = team.players.filter(
          (player) => player.product_id === jersey.product_id
        )
        return (
          <div key={jersey.product_id}>
            <JerseyHeading
              jersey={jersey}
              note={
                jersey.quantity === 1
                  ? "1 jersey"
                  : `${jersey.quantity} jerseys`
              }
            />
            {players.length > 0 && (
              <table className="mt-3 w-full table-fixed text-left text-sm">
                <caption className="sr-only">{jersey.title}</caption>
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-2/5 py-2 pr-2 font-normal">
                      Jersey name
                    </th>
                    <th scope="col" className="py-2 pr-2 font-normal">
                      Number
                    </th>
                    <th scope="col" className="py-2 pr-2 font-normal">
                      Size
                    </th>
                    <th scope="col" className="py-2 text-right font-normal">
                      Quantity
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {players.map((player, index) => (
                    <tr key={index} className="align-top">
                      <td className="break-words py-2 pr-2 font-medium uppercase">
                        {player.name || "-"}
                      </td>
                      <td className="py-2 pr-2 tabular-nums">
                        {player.number || "-"}
                      </td>
                      <td className="break-words py-2 pr-2">
                        {jersey.sizes.find(
                          ({ variant_id }) => variant_id === player.variant_id
                        )?.title ?? "-"}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {player.quantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )
      })}
      <TeamConversation
        id={team.id}
        orderId={order.id}
        conversation={team.conversation}
      />
    </section>
  ))
}
