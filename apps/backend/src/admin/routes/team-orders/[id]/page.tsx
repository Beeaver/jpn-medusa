import {
  Badge,
  Button,
  Container,
  Copy,
  Heading,
  Input,
  Select,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import type { TeamOrderDetail } from "../../../../lib/team-orders/orders"
import type { TeamPlayer } from "../../../../lib/team-orders/rules"
import { TeamDesign, useConversation } from "../../../components/team-design"
import { adminFetch } from "../../../lib/staff-access"
import {
  downloadPlayers,
  jerseyLabel,
  JerseyBack,
  sizeLabel,
  TeamStatusBadge,
} from "../../../lib/team-orders"

const sentence = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ")
const date = (value: string) => new Date(value).toLocaleDateString()

const TeamOrderPage = () => {
  const { id } = useParams()
  const client = useQueryClient()
  const key = ["team-orders", "detail", id]
  const { data: team, error } = useQuery({
    queryKey: key,
    queryFn: async () =>
      (
        await adminFetch<{ team_order: TeamOrderDetail }>(`team-orders/${id}`)
      ).team_order,
    // The list may be open for editing; a save says when it is out of date.
    refetchOnWindowFocus: false,
  })

  const action = useMutation({
    mutationFn: ({
      path,
      body = {},
      method,
    }: {
      path: string
      body?: unknown
      method?: string
      done: string
    }) =>
      adminFetch<{ team_order: TeamOrderDetail }>(
        `team-orders/${id}/${path}`,
        body,
        method
      ),
    onSuccess: ({ team_order }, { done }) => {
      client.setQueryData(key, team_order)
      client.invalidateQueries({ queryKey: ["team-orders", "list"] })
      toast.success(done)
    },
    onError: (cause) => toast.error(cause.message),
  })

  if (!team) {
    return (
      <Container>
        <Text size="small" className="text-ui-fg-subtle">
          {error ? error.message : "Loading…"}
        </Text>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Summary team={team} />
      {!team.sizes_on_order && !team.order.canceled && (
        <DetailsLink team={team} action={action} />
      )}
      <TeamDesign
        id={team.id}
        customer={team.order.customer}
        isDone={team.status === "done"}
      />
      <Players key={team.revision} team={team} action={action} />
      {!!team.players.length && <Preview team={team} />}
    </div>
  )
}

type Action = ReturnType<
  typeof useMutation<
    { team_order: TeamOrderDetail },
    Error,
    { path: string; body?: unknown; method?: string; done: string }
  >
>

const Summary = ({ team }: { team: TeamOrderDetail }) => {
  const { order } = team
  const facts = [
    ["Customer", order.customer || "-"],
    ["Phone", order.phone ?? "-"],
    ["Email", order.email ?? "-"],
    ["Channel", order.channel ?? "-"],
    ["Ordered", date(order.created_at)],
    [
      "Order total",
      `${order.currency_code.toUpperCase()} ${order.total.toLocaleString()}`,
    ],
    ["Payment", sentence(order.payment_status)],
  ]
  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <Heading>{team.team_name}</Heading>
          <TeamStatusBadge status={team.status} canceled={order.canceled} />
        </div>
        <Button size="small" variant="secondary" asChild>
          <Link to={`/orders/${order.id}`}>{`Open order #${order.display_id}`}</Link>
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="txt-compact-small text-ui-fg-subtle">{label}</dt>
            <dd className="txt-compact-small-plus break-words">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Container>
  )
}

const DetailsLink = ({
  team,
  action,
}: {
  team: TeamOrderDetail
  action: Action
}) => {
  const prompt = usePrompt()
  const { link } = team

  const create = async () => {
    if (
      link &&
      !(await prompt({
        title: "Make a new link?",
        description: "The current link stops working straight away.",
        confirmText: "Make a new link",
      }))
    ) {
      return
    }
    action.mutate({ path: "link", done: "Link ready to share" })
  }

  return (
    <Container className="flex flex-col gap-4 px-6 py-4">
      <div>
        <Heading level="h2">Link for the team</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {link
            ? `Send this to the customer. Anyone with the link can fill in names, numbers and sizes until ${date(link.expires_at)}. It shows no prices or contact details.`
            : "Make a secure link where the team can fill in names, numbers and sizes. You can also fill in the list below yourself."}
        </Text>
      </div>
      {link && (
        <div className="flex items-center gap-2">
          <div className="max-w-2xl flex-1">
            <Input readOnly value={link.url} aria-label="Link for the team" />
          </div>
          <Copy content={link.url} />
        </div>
      )}
      <div className="flex gap-2">
        <Button
          size="small"
          variant={link ? "secondary" : "primary"}
          disabled={action.isPending}
          onClick={create}
        >
          {link ? "Make a new link" : "Make a link"}
        </Button>
        {link && (
          <Button
            size="small"
            variant="transparent"
            disabled={action.isPending}
            onClick={() =>
              action.mutate({
                path: "link",
                method: "DELETE",
                done: "The link no longer works",
              })
            }
          >
            Turn off
          </Button>
        )}
      </div>
    </Container>
  )
}

const Players = ({
  team,
  action,
}: {
  team: TeamOrderDetail
  action: Action
}) => {
  const prompt = usePrompt()
  const { data: conversation } = useConversation(team.id)
  /** The customer approved the design, and the list with it. */
  const isLocked =
    conversation?.approved_version != null && team.status !== "collecting"
  const [rows, setRows] = useState(team.players)
  const [dirty, setDirty] = useState(false)
  const editable =
    team.status !== "done" && !team.order.canceled && !isLocked
  /** Sizes on the order are changed there, with their stock and price. */
  const canResize = editable && !team.sizes_on_order

  const change = (next: TeamPlayer[]) => {
    setRows(next)
    setDirty(true)
  }
  const update = (index: number, changes: Partial<TeamPlayer>) =>
    change(rows.map((row, i) => (i === index ? { ...row, ...changes } : row)))
  const count = (productId: string) =>
    rows.reduce(
      (sum, r) => sum + (r.product_id === productId ? r.quantity || 0 : 0),
      0
    )
  const unfilled = team.jerseys.find((j) => count(j.product_id) < j.quantity)

  const confirm = async () => {
    const ok = await prompt({
      title: "Confirm these details?",
      description:
        "The sizes are put on the order and set aside from stock, and the team's link stops working. The order total stays the same.",
      confirmText: "Confirm details",
      variant: "confirmation",
    })
    if (!ok) {
      return
    }
    action.mutate(
      { path: "confirm", done: "Details confirmed, ready to print" },
      {
        onError: async (error) => {
          if (
            error.message.startsWith("Not enough stock") &&
            (await prompt({
              title: "Not enough stock",
              description: `${error.message.replace("Not enough stock. ", "")} You can go ahead if you are having them made or restocked.`,
              confirmText: "Confirm anyway",
            }))
          ) {
            action.mutate({
              path: "confirm",
              body: { allow_backorder: true },
              done: "Details confirmed, ready to print",
            })
          }
        },
      }
    )
  }
  const print = async () => {
    if (
      conversation?.latest_version != null &&
      conversation.approved_version === null &&
      !(await prompt({
        title: "Print without an approval?",
        description: "The customer hasn't approved the latest design yet.",
        confirmText: "Start printing",
      }))
    ) {
      return
    }
    setStatus("printing", "Marked as printing")
  }
  const setStatus = (status: string, done: string) =>
    action.mutate({ path: "status", body: { status }, done })

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">Players</Heading>
          <div className="mt-1 flex flex-wrap gap-1">
            {team.jerseys.map((jersey) => (
              <Badge
                key={jersey.product_id}
                size="2xsmall"
                color={
                  count(jersey.product_id) === jersey.quantity ? "green" : "orange"
                }
              >
                {`${jerseyLabel(jersey)}: ${count(jersey.product_id)} of ${jersey.quantity}`}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!!team.players.length && (
            <Button
              size="small"
              variant="secondary"
              disabled={dirty}
              onClick={() => downloadPlayers(team)}
            >
              Download for printing
            </Button>
          )}
          {dirty ? (
            <Button
              size="small"
              isLoading={action.isPending}
              onClick={() =>
                action.mutate({
                  path: "players",
                  body: { revision: team.revision, players: rows },
                  done: "Players saved",
                })
              }
            >
              Save players
            </Button>
          ) : team.order.canceled ? null : team.status === "submitted" ? (
            <Button size="small" isLoading={action.isPending} onClick={confirm}>
              Confirm details
            </Button>
          ) : team.status === "ready" ? (
            <Button
              size="small"
              isLoading={action.isPending}
              onClick={print}
            >
              Start printing
            </Button>
          ) : team.status === "printing" ? (
            <Button
              size="small"
              isLoading={action.isPending}
              onClick={() => setStatus("done", "Marked as done")}
            >
              Mark as done
            </Button>
          ) : team.status === "done" ? (
            <Button
              size="small"
              variant="secondary"
              isLoading={action.isPending}
              onClick={() => setStatus("printing", "Back to printing")}
            >
              Back to printing
            </Button>
          ) : null}
        </div>
      </div>

      {rows.length ? (
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Jersey</Table.HeaderCell>
                <Table.HeaderCell>Name</Table.HeaderCell>
                <Table.HeaderCell>Number</Table.HeaderCell>
                <Table.HeaderCell>Size</Table.HeaderCell>
                <Table.HeaderCell>Quantity</Table.HeaderCell>
                {canResize && <Table.HeaderCell />}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((row, index) => {
                const jersey = team.jerseys.find(
                  (j) => j.product_id === row.product_id
                )
                const label = `player ${index + 1}`
                return (
                  <Table.Row key={index}>
                    <Table.Cell className="min-w-44">
                      {canResize && team.jerseys.length > 1 ? (
                        <Select
                          size="small"
                          value={row.product_id}
                          onValueChange={(product_id) =>
                            update(index, { product_id, variant_id: null })
                          }
                        >
                          <Select.Trigger aria-label={`Jersey of ${label}`}>
                            <Select.Value />
                          </Select.Trigger>
                          <Select.Content>
                            {team.jerseys.map((j) => (
                              <Select.Item key={j.product_id} value={j.product_id}>
                                {jerseyLabel(j)}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                      ) : (
                        jersey && jerseyLabel(jersey)
                      )}
                    </Table.Cell>
                    <Table.Cell className="min-w-40">
                      {editable ? (
                        <Input
                          size="small"
                          maxLength={20}
                          aria-label={`Name of ${label}`}
                          value={row.name}
                          onChange={(e) => update(index, { name: e.target.value })}
                        />
                      ) : (
                        row.name
                      )}
                    </Table.Cell>
                    <Table.Cell className="min-w-20">
                      {editable ? (
                        <Input
                          size="small"
                          inputMode="numeric"
                          maxLength={3}
                          aria-label={`Number of ${label}`}
                          value={row.number}
                          onChange={(e) =>
                            update(index, {
                              number: e.target.value.replace(/\D/g, ""),
                            })
                          }
                        />
                      ) : (
                        row.number
                      )}
                    </Table.Cell>
                    <Table.Cell className="min-w-28">
                      {canResize ? (
                        <Select
                          size="small"
                          value={row.variant_id ?? ""}
                          onValueChange={(variant_id) =>
                            update(index, { variant_id })
                          }
                        >
                          <Select.Trigger aria-label={`Size of ${label}`}>
                            <Select.Value placeholder="Size" />
                          </Select.Trigger>
                          <Select.Content>
                            {jersey?.sizes.map((s) => (
                              <Select.Item key={s.variant_id} value={s.variant_id}>
                                {s.title}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                      ) : (
                        sizeLabel(team, row)
                      )}
                    </Table.Cell>
                    <Table.Cell className="min-w-20">
                      {canResize ? (
                        <Input
                          size="small"
                          type="number"
                          min={1}
                          aria-label={`Quantity of ${label}`}
                          value={row.quantity || ""}
                          onChange={(e) =>
                            update(index, { quantity: Number(e.target.value) })
                          }
                        />
                      ) : (
                        row.quantity
                      )}
                    </Table.Cell>
                    {canResize && (
                      <Table.Cell className="text-right">
                        <Button
                          size="small"
                          variant="transparent"
                          aria-label={`Remove ${label}`}
                          onClick={() => change(rows.filter((_, i) => i !== index))}
                        >
                          Remove
                        </Button>
                      </Table.Cell>
                    )}
                  </Table.Row>
                )
              })}
            </Table.Body>
          </Table>
        </div>
      ) : (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          No details yet.
        </Text>
      )}
      {canResize && unfilled && (
        <div className="px-6 py-3">
          <Button
            size="small"
            variant="secondary"
            onClick={() =>
              change([
                ...rows,
                {
                  product_id: unfilled.product_id,
                  variant_id: null,
                  name: "",
                  number: "",
                  quantity: 1,
                },
              ])
            }
          >
            Add player
          </Button>
        </div>
      )}
      {isLocked && team.status !== "done" && !team.order.canceled && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-3">
          The customer approved the design, so this list is locked. Reopen the
          design to change it.
        </Text>
      )}
      {editable && team.sizes_on_order && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-3">
          Names and numbers can change here. To change a size, edit the order.
        </Text>
      )}
    </Container>
  )
}

const Preview = ({ team }: { team: TeamOrderDetail }) => (
  <Container className="px-6 py-4">
    <Heading level="h2">Preview</Heading>
    <ul className="mt-3 grid grid-cols-3 gap-4 md:grid-cols-6">
      {team.players.map((player, index) => (
        <li key={index} className="text-center">
          <JerseyBack name={player.name} number={player.number} />
          <Text size="xsmall" weight="plus" className="break-words uppercase">
            {[player.name, player.number].filter(Boolean).join(" · ")}
          </Text>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {[
              sizeLabel(team, player) || "No size yet",
              player.quantity > 1 && `× ${player.quantity}`,
              team.jerseys.find((j) => j.product_id === player.product_id)
                ?.role === "goalkeeper" && "goalkeeper",
            ]
              .filter(Boolean)
              .join(" ")}
          </Text>
        </li>
      ))}
    </ul>
  </Container>
)

export default TeamOrderPage
