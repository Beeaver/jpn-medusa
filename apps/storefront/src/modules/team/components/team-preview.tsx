import { findSharedNumbers, TeamJersey, TeamPlayer } from "@lib/util/team"
import { JerseyBack } from "@xsite/atom-jersey-back"

/** Every player's name and number, to check before confirming. */
export default function TeamPreview({
  jerseys,
  players,
}: {
  jerseys: TeamJersey[]
  players: TeamPlayer[]
}) {
  const shared = findSharedNumbers(players)

  return (
    <div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-5">
        {players.map((player, index) => {
          const jersey = jerseys.find((j) => j.product_id === player.product_id)
          const size = jersey?.sizes.find(
            (s) => s.variant_id === player.variant_id
          )
          return (
            <li key={index} className="min-w-0 text-center">
              <div className="bg-muted p-3">
                <JerseyBack
                  name={player.name.toUpperCase()}
                  number={player.number}
                  color={
                    jersey?.role === "goalkeeper"
                      ? "var(--foreground)"
                      : "var(--primary)"
                  }
                  textColor="#fff"
                  className="w-full"
                />
              </div>
              <p className="mt-2 break-words text-sm font-semibold uppercase">
                {[player.name, player.number].filter(Boolean).join(" · ")}
              </p>
              <p className="text-sm">
                {`Size ${size?.title ?? "to choose"}${
                  player.quantity > 1 ? `, ${player.quantity} jerseys` : ""
                }`}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {jersey?.title}
              </p>
            </li>
          )
        })}
      </ul>
      {shared.length > 0 && (
        <p className="mt-4 text-sm font-medium">
          {`More than one player has number ${shared.join(
            " and "
          )}. That's fine if you meant it.`}
        </p>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        This drawing is for checking spelling and numbers. The lettering and
        colours on your jersey will look different.
      </p>
    </div>
  )
}
