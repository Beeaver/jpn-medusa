import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ShoppingBag } from "@medusajs/icons"
import { Container, Heading, Select, Tabs, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import type { Shop } from "../../../lib/in-store-sales/shared"
import { DaySales } from "../../components/in-store-day"
import { NewSale } from "../../components/in-store-new-sale"
import { adminFetch } from "../../lib/staff-access"

/** Remembered on this device, because a counter stays in one shop. */
const SHOP_KEY = "in-store-sale-shop"

const readShop = () => {
  try {
    return localStorage.getItem(SHOP_KEY)
  } catch {
    return null
  }
}

const InStoreSalePage = () => {
  const [chosen, setChosen] = useState(readShop)
  const { data, error } = useQuery({
    queryKey: ["in-store-sales", "shops"],
    queryFn: () => adminFetch<{ shops: Shop[] }>("in-store-sales/shops"),
  })
  const shops = data?.shops
  const shop =
    shops?.find((s) => s.id === chosen) ??
    // With several shops, a wrong guess would take the other shop's stock.
    (shops?.length === 1 ? shops[0] : undefined)

  const choose = (id: string) => {
    setChosen(id)
    try {
      localStorage.setItem(SHOP_KEY, id)
    } catch {
      // Only asked again next time.
    }
  }

  return (
    <Tabs defaultValue="new" className="flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div>
          <Heading>In-store sale</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {shop
              ? `Takes stock from ${shop.name}. Orders go to ${shop.channel.name}.`
              : "Record what a customer buys in the shop."}
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {shops && shops.length > 1 && (
            <Select value={shop?.id ?? ""} onValueChange={choose}>
              <Select.Trigger aria-label="Shop" className="w-48">
                <Select.Value placeholder="Choose your shop" />
              </Select.Trigger>
              <Select.Content>
                {shops.map((s) => (
                  <Select.Item key={s.id} value={s.id}>
                    {s.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          )}
          <Tabs.List>
            <Tabs.Trigger value="new">New sale</Tabs.Trigger>
            <Tabs.Trigger value="day">Sales of the day</Tabs.Trigger>
          </Tabs.List>
        </div>
      </Container>

      {!shop ? (
        <Container className="px-4 py-4 sm:px-6">
          <Text size="small">
            {error
              ? error.message
              : !shops
              ? "Loading…"
              : shops.length
              ? "Choose your shop to start. This device remembers it."
              : "You have no shop yet. Ask an owner to give you access to a channel."}
          </Text>
        </Container>
      ) : (
        <>
          {/* Kept while looking at the day's sales, so a bag isn't lost. */}
          <Tabs.Content
            value="new"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <NewSale key={shop.id} shop={shop} />
          </Tabs.Content>
          <Tabs.Content value="day">
            <DaySales key={shop.id} shop={shop} />
          </Tabs.Content>
        </>
      )}
    </Tabs>
  )
}

export const config = defineRouteConfig({
  label: "In-store sale",
  icon: ShoppingBag,
  rank: 1,
})

export default InStoreSalePage
