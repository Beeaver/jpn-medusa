import { listProducts } from "@lib/data/products"
import { getBagTeamOrder, getTeamSetup } from "@lib/data/team"
import { TeamJersey, toTeamJersey } from "@lib/util/team"
import { getDisplayPrice } from "@lib/util/xsite"
import TeamForm from "@modules/team/templates/team-form"
import { Metadata } from "next"
import { notFound } from "next/navigation"

export const metadata: Metadata = {
  title: "Order for your team | Jersey Pasal Nepal",
  robots: { index: false },
}

export default async function TeamOrderPage(props: {
  params: Promise<{ countryCode: string; handle: string }>
  searchParams: Promise<{ edit?: string }>
}) {
  const { countryCode, handle } = await props.params
  const { edit } = await props.searchParams

  const [setup, editing, product] = await Promise.all([
    getTeamSetup(countryCode),
    edit ? getBagTeamOrder(edit, countryCode) : undefined,
    listProducts({ countryCode, queryParams: { handle } }).then(
      ({ response }) => response.products[0]
    ),
  ])
  const price = product && getDisplayPrice(product)

  if (!product || !price || !setup.products[product.id]) {
    notFound()
  }

  const startIds = editing?.jerseys.map((j) => j.product_id) ?? [product.id]
  const goalkeeperIds = Object.keys(setup.products).filter(
    (id) => setup.products[id] === "goalkeeper"
  )
  const ids = Array.from(new Set([...startIds, ...goalkeeperIds]))
  // Leaves out jerseys that are not on sale in this channel.
  const { response } = await listProducts({
    countryCode,
    queryParams: { id: ids, limit: ids.length },
  })
  const jerseys = new Map<string, TeamJersey>(
    response.products.flatMap((p) => {
      const role = setup.products[p.id]
      const jersey = role && toTeamJersey(p, role)
      return jersey?.sizes.length ? [[p.id, jersey] as const] : []
    })
  )
  const pick = (list: string[]) => list.flatMap((id) => jerseys.get(id) ?? [])
  const start = pick(startIds)

  if (!start.length) {
    notFound()
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 md:px-8">
      <TeamForm
        key={editing?.id}
        jerseys={start}
        goalkeepers={pick(goalkeeperIds)}
        pricing={setup.pricing}
        currency={price.currency}
        editing={editing}
      />
    </div>
  )
}
