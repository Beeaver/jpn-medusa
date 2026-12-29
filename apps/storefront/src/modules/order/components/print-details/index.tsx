import { getPrint } from "@lib/util/jersey-options"
import { HttpTypes } from "@medusajs/types"
import DetailsDialog from "@modules/order/components/details-dialog"
import PlayerTable from "@modules/order/components/player-table"
import JerseyHeading from "@modules/team/components/jersey-heading"

/** The names and numbers on single jerseys. Teams have their own details. */
export default function PrintDetails({
  order,
}: {
  order: HttpTypes.StoreOrder
}) {
  const items = (order.items ?? []).filter(getPrint)
  if (!items.length) return null

  const count = items.reduce((sum, { quantity }) => sum + quantity, 0)

  return (
    <DetailsDialog
      title="Printed name and number"
      summary={count === 1 ? "1 jersey" : `${count} jerseys`}
      description="What we print on your order."
    >
      {items.map((item) => {
        const title = item.product_title ?? item.title
        const { name, number } = getPrint(item)!

        return (
          <div key={item.id}>
            <JerseyHeading
              jersey={{ title, thumbnail: item.thumbnail, role: "player" }}
            />
            <PlayerTable
              caption={title}
              rows={[
                {
                  name,
                  number,
                  size: item.variant_title,
                  quantity: item.quantity,
                },
              ]}
            />
          </div>
        )
      })}
    </DetailsDialog>
  )
}
