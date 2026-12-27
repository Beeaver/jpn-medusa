import { getPrintText } from "@lib/util/jersey-options"
import { getTeamName, getTeamOrderId } from "@lib/util/team"
import { HttpTypes } from "@medusajs/types"
import { Table, Text } from "@modules/common/components/ui"

import LineItemOptions from "@modules/common/components/line-item-options"
import LineItemPrice from "@modules/common/components/line-item-price"
import LineItemUnitPrice from "@modules/common/components/line-item-unit-price"
import Thumbnail from "@modules/products/components/thumbnail"

type ItemProps = {
  item: HttpTypes.StoreCartLineItem | HttpTypes.StoreOrderLineItem
  currencyCode: string
  teamNote?: string
}

const Item = ({
  item,
  currencyCode,
  teamNote = "We'll send you a link to fill in names, numbers and sizes.",
}: ItemProps) => {
  return (
    <Table.Row className="w-full" data-testid="product-row">
      <Table.Cell className="!pl-0 p-4 w-24">
        <div className="flex w-16">
          <Thumbnail thumbnail={item.thumbnail} size="square" />
        </div>
      </Table.Cell>

      <Table.Cell className="text-left">
        <Text
          className="txt-medium-plus text-ui-fg-base"
          data-testid="product-name"
        >
          {item.product_title}
        </Text>
        {item.variant ? (
          <LineItemOptions
            variant={item.variant}
            data-testid="product-variant"
          />
        ) : (
          getTeamOrderId(item) && (
            <Text className="text-ui-fg-subtle">{teamNote}</Text>
          )
        )}
        {getPrintText(item) && (
          <Text className="text-ui-fg-subtle">
            Printed: {getPrintText(item)}
          </Text>
        )}
        {getTeamName(item) && (
          <Text className="text-ui-fg-subtle">
            Team order: {getTeamName(item)}
          </Text>
        )}
      </Table.Cell>

      <Table.Cell className="!pr-0">
        <span className="!pr-0 flex flex-col items-end h-full justify-center">
          <span className="flex gap-x-1 ">
            <Text className="text-ui-fg-muted">
              <span data-testid="product-quantity">{item.quantity}</span>x{" "}
            </Text>
            <LineItemUnitPrice
              item={item}
              style="tight"
              currencyCode={currencyCode}
            />
          </span>

          <LineItemPrice
            item={item}
            style="tight"
            currencyCode={currencyCode}
          />
        </span>
      </Table.Cell>
    </Table.Row>
  )
}

export default Item
