import { getPrint } from "@lib/util/jersey-options"
import { HttpTypes } from "@medusajs/types"
import DetailsDialog from "@modules/order/components/details-dialog"
import PlayerTable from "@modules/order/components/player-table"
import JerseyHeading from "@modules/team/components/jersey-heading"

/** The name and number on a single jersey. Teams have their own details. */
export default function PrintDetails({
  item,
}: {
  item: HttpTypes.StoreOrderLineItem
}) {
  const print = getPrint(item)
  if (!print) return null

  const title = item.product_title ?? item.title

  return (
    <DetailsDialog
      title="Printed name and number"
      description="What we print on this jersey."
    >
      <div>
        <JerseyHeading
          jersey={{ title, thumbnail: item.thumbnail, role: "player" }}
        />
        <PlayerTable
          caption={title}
          rows={[
            {
              name: print.name,
              number: print.number,
              size: item.variant_title,
              quantity: item.quantity,
            },
          ]}
        />
      </div>
    </DetailsDialog>
  )
}
