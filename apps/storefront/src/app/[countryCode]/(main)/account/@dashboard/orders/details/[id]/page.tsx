import { retrieveOrder } from "@lib/data/orders"
import { listOrderTeams } from "@lib/data/team"
import { getTeamOrderId } from "@lib/util/team"
import OrderDetailsTemplate from "@modules/order/templates/order-details-template"
import { Metadata } from "next"
import { notFound } from "next/navigation"

type Props = {
  params: Promise<{ countryCode: string; id: string }>
  /** `team` is in the links of the emails about its design. */
  searchParams: Promise<{ team?: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const order = await retrieveOrder(params.id).catch(() => null)

  if (!order) {
    notFound()
  }

  return {
    title: `Order #${order.display_id}`,
    description: `View your order`,
  }
}

export default async function OrderDetailPage(props: Props) {
  const params = await props.params
  const { team } = await props.searchParams
  const order = await retrieveOrder(params.id).catch(() => null)

  if (!order) {
    notFound()
  }

  const teams = order.items?.some(getTeamOrderId)
    ? await listOrderTeams(order.id)
    : []

  return (
    <OrderDetailsTemplate
      order={order}
      channel={params.countryCode}
      teams={teams}
      openTeam={team}
    />
  )
}
