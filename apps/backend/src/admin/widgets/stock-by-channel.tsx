import { defineWidgetConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Container,
  Heading,
  Input,
  Select,
  Table,
  Text,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import type { ChannelStock, StockFilter } from "../../lib/channel-stock/list"
import { adminFetch, Channel } from "../lib/staff-access"

const PAGE_SIZE = 20
const ALL = "all"

/** Kept in the address, apart from the names Medusa's own list uses. */
const PARAMS = {
  channel: "channel",
  q: "channel_q",
  stock: "channel_stock",
  page: "channel_page",
}

const STOCK_LABELS: Record<StockFilter, string> = {
  in_stock: "In stock",
  out_of_stock: "Out of stock",
  all: "In and out of stock",
}

/**
 * Filters Inventory by sales channel. Medusa's own list always shows totals
 * over all locations, so with a channel chosen this list takes its place.
 */
const StockByChannel = () => {
  const [params, setParams] = useSearchParams()
  const channelId = params.get(PARAMS.channel)

  const { data, error } = useQuery({
    queryKey: ["channel-stock", "channels"],
    queryFn: () =>
      adminFetch<{ sales_channels: Channel[] }>(
        "sales-channels?limit=200&fields=id,name&order=name"
      ),
  })

  const choose = (value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      Object.values(PARAMS).forEach((name) => next.delete(name))
      if (value !== ALL) {
        next.set(PARAMS.channel, value)
      }
      return next
    })

  return (
    // Medusa places widgets below its list; the filter belongs above it.
    <div className="stock-by-channel order-first flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Text size="small" leading="compact" weight="plus">
            Sales channel
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {error
              ? error.message
              : "Choose a channel to see only its products and stock."}
          </Text>
        </div>
        <div className="w-64">
          <Select size="small" value={channelId ?? ALL} onValueChange={choose}>
            <Select.Trigger aria-label="Sales channel">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={ALL}>All channels</Select.Item>
              {data?.sales_channels.map((channel) => (
                <Select.Item key={channel.id} value={channel.id}>
                  {channel.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </Container>
      {channelId && (
        <>
          <style>{".stock-by-channel ~ *, :has(~ .stock-by-channel) { display: none }"}</style>
          <ChannelStockTable
            key={channelId}
            channelId={channelId}
            name={data?.sales_channels.find((c) => c.id === channelId)?.name}
          />
        </>
      )}
    </div>
  )
}

const ChannelStockTable = ({
  channelId,
  name,
}: {
  channelId: string
  name?: string
}) => {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const q = params.get(PARAMS.q) ?? ""
  const asked = params.get(PARAMS.stock) as StockFilter
  const stock = asked in STOCK_LABELS ? asked : "in_stock"
  const page = Math.max(0, (Number(params.get(PARAMS.page)) || 1) - 1)

  const setParam = (param: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(PARAMS.page)
        value ? next.set(param, value) : next.delete(param)
        return next
      },
      { replace: true }
    )

  const [search, setSearch] = useState(q)
  useEffect(() => {
    if (search === q) {
      return
    }
    const timer = setTimeout(() => setParam(PARAMS.q, search), 300)
    return () => clearTimeout(timer)
  }, [search])

  const request = new URLSearchParams({
    sales_channel_id: channelId,
    stock,
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
    ...(q ? { q } : {}),
  }).toString()
  const { data, error } = useQuery({
    queryKey: ["channel-stock", "list", request],
    queryFn: () => adminFetch<ChannelStock>(`channel-stock?${request}`),
    placeholderData: keepPreviousData,
  })

  const locations = data?.locations ?? []
  const pageCount = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))
  const goTo = (index: number) => setParam(PARAMS.page, String(index + 1))

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading>{name ? `${name} stock` : "Channel stock"}</Heading>
          {data && (
            <Text size="small" className="text-ui-fg-subtle">
              {locations.length
                ? `Sells from ${locations.map((l) => l.name).join(" and ")}`
                : "This channel has no stock location, so it has no stock to sell. Add one under Settings > Locations & Shipping."}
            </Text>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select
              size="small"
              value={stock}
              onValueChange={(value) => setParam(PARAMS.stock, value)}
            >
              <Select.Trigger aria-label="Stock">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {Object.entries(STOCK_LABELS).map(([value, label]) => (
                  <Select.Item key={value} value={value}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <Input
            type="search"
            size="small"
            placeholder="Product, size or SKU"
            aria-label="Search stock"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      {error ? (
        <Text size="small" className="px-6 py-4">
          {error.message}
        </Text>
      ) : !data ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          Loading…
        </Text>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 px-6 py-3">
            <Badge size="2xsmall">{`${data.count} sizes`}</Badge>
            <Badge size="2xsmall">{`${data.totals.stocked} in stock`}</Badge>
            <Badge size="2xsmall">{`${data.totals.reserved} reserved`}</Badge>
            <Badge size="2xsmall" color="green">
              {`${data.totals.available} available`}
            </Badge>
          </div>
          {data.items.length ? (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>Product</Table.HeaderCell>
                    <Table.HeaderCell>Size</Table.HeaderCell>
                    <Table.HeaderCell>SKU</Table.HeaderCell>
                    {locations.length > 1 &&
                      locations.map((location) => (
                        <Table.HeaderCell
                          key={location.id}
                          className="text-right"
                        >
                          {location.name}
                        </Table.HeaderCell>
                      ))}
                    <Table.HeaderCell className="text-right">
                      In stock
                    </Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      Reserved
                    </Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      Available
                    </Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {data.items.map((item) => (
                    <Table.Row
                      key={item.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/inventory/${item.id}`)}
                    >
                      <Table.Cell>
                        <Link
                          to={`/inventory/${item.id}`}
                          className="text-ui-fg-base"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {item.product}
                        </Link>
                      </Table.Cell>
                      <Table.Cell>{item.variant}</Table.Cell>
                      <Table.Cell>{item.sku ?? "-"}</Table.Cell>
                      {locations.length > 1 &&
                        locations.map((location) => (
                          <Table.Cell key={location.id} className="text-right">
                            {item.by_location[location.id] ?? 0}
                          </Table.Cell>
                        ))}
                      <Table.Cell className="text-right">
                        {item.stocked}
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        {item.reserved}
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        {item.available}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
              <Table.Pagination
                count={data.count}
                pageSize={PAGE_SIZE}
                pageIndex={page}
                pageCount={pageCount}
                canPreviousPage={page > 0}
                canNextPage={page < pageCount - 1}
                previousPage={() => goTo(page - 1)}
                nextPage={() => goTo(page + 1)}
              />
            </div>
          ) : (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              Nothing matches. Try another stock filter or search.
            </Text>
          )}
          {data.not_in_channel > 0 && (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              {`${data.not_in_channel} more sizes have stock at these locations, but their products are not in this channel.`}
            </Text>
          )}
        </>
      )}
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "inventory_item.list" })

export default StockByChannel
