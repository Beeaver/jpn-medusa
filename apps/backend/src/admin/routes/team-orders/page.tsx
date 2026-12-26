import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  Input,
  Table,
  Tabs,
  Text,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import type { TeamOrderList } from "../../../lib/team-orders/orders"
import type { TeamStatus } from "../../../lib/team-orders/rules"
import { adminFetch, Channel, useMyAccess } from "../../lib/staff-access"
import { DesignBadge, STATUS_LABELS, TeamStatusBadge } from "../../lib/team-orders"

const PAGE_SIZE = 20
const ALL = "all"

const TeamOrdersPage = () => {
  const navigate = useNavigate()
  const access = useMyAccess()
  const [params, setParams] = useSearchParams()
  const status = params.get("status") ?? ALL
  const q = params.get("q") ?? ""
  const page = Math.max(0, (Number(params.get("page")) || 1) - 1)

  /** Any other change starts again at the first page. */
  const setParam = (name: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete("page")
        value ? next.set(name, value) : next.delete(name)
        return next
      },
      { replace: true }
    )

  const [search, setSearch] = useState(q)
  useEffect(() => {
    if (search === q) {
      return
    }
    const timer = setTimeout(() => setParam("q", search), 300)
    return () => clearTimeout(timer)
  }, [search])

  const request = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
    ...(q ? { q } : {}),
    ...(status in STATUS_LABELS ? { status } : {}),
  }).toString()
  const { data, error } = useQuery({
    queryKey: ["team-orders", "list", request],
    queryFn: () => adminFetch<TeamOrderList>(`team-orders?${request}`),
    placeholderData: keepPreviousData,
  })
  const channels = useQuery({
    queryKey: ["team-orders", "channels"],
    queryFn: () =>
      adminFetch<{ sales_channels: Channel[] }>(
        "sales-channels?limit=200&fields=id,name"
      ),
  })
  const channelName = (id: string | null) =>
    channels.data?.sales_channels.find((c) => c.id === id)?.name ?? "-"

  const total = Object.values(data?.counts ?? {}).reduce((a, b) => a + b, 0)
  const pageCount = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading>Team orders</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Jerseys with names and numbers for a whole team.
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="search"
            size="small"
            placeholder="Team, order or customer"
            aria-label="Search team orders"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {access.data?.full_access && (
            <Button size="small" variant="secondary" asChild>
              <Link to="/team-orders/setup">Set up</Link>
            </Button>
          )}
        </div>
      </div>

      <Tabs
        value={status}
        onValueChange={(value) => setParam("status", value === ALL ? "" : value)}
        className="overflow-x-auto px-6 py-3"
      >
        <Tabs.List>
          <Tabs.Trigger value={ALL}>{`All (${total})`}</Tabs.Trigger>
          {(Object.keys(STATUS_LABELS) as TeamStatus[]).map((key) => (
            <Tabs.Trigger key={key} value={key} className="whitespace-nowrap">
              {`${STATUS_LABELS[key]} (${data?.counts[key] ?? 0})`}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs>

      {error ? (
        <Text size="small" className="px-6 py-4">
          {error.message}
        </Text>
      ) : !data ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          Loading…
        </Text>
      ) : !data.team_orders.length ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {q || status !== ALL
            ? "Nothing matches. Try another search or status."
            : "No team orders yet. They appear here once a customer places one."}
        </Text>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Team</Table.HeaderCell>
                <Table.HeaderCell>Order</Table.HeaderCell>
                <Table.HeaderCell>Customer</Table.HeaderCell>
                <Table.HeaderCell>Channel</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Design</Table.HeaderCell>
                <Table.HeaderCell className="text-right">
                  Jerseys
                </Table.HeaderCell>
                <Table.HeaderCell className="text-right">
                  Details filled
                </Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {data.team_orders.map((team) => (
                <Table.Row
                  key={team.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/team-orders/${team.id}`)}
                >
                  <Table.Cell>
                    <Link
                      to={`/team-orders/${team.id}`}
                      className="text-ui-fg-base"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {team.team_name}
                    </Link>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    {`#${team.display_id}, ${new Date(team.created_at).toLocaleDateString()}`}
                  </Table.Cell>
                  <Table.Cell>{team.customer || team.email}</Table.Cell>
                  <Table.Cell>{channelName(team.sales_channel_id)}</Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    <TeamStatusBadge {...team} />
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    <DesignBadge design={team.design} />
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap text-right">
                    {team.goalkeepers
                      ? `${team.quantity} (${team.goalkeepers} goalkeeper)`
                      : team.quantity}
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    {`${team.filled} of ${team.quantity}`}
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
            previousPage={() => setParam("page", String(page))}
            nextPage={() => setParam("page", String(page + 2))}
          />
        </div>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({ label: "Team orders" })

export default TeamOrdersPage
