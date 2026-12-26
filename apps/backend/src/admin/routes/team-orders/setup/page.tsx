import {
  Badge,
  Button,
  Checkbox,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Table,
  Tabs,
  Text,
  toast,
} from "@medusajs/ui"
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { FormEvent, useEffect, useState } from "react"
import type { JerseyRole, TeamPricing } from "../../../../lib/team-orders/rules"
import { adminFetch } from "../../../lib/staff-access"

type Setup = { products: Record<string, JerseyRole>; pricing: TeamPricing }

const PAGE_SIZE = 20
const ROLE_LABELS: Record<JerseyRole, string> = {
  player: "Team jersey",
  goalkeeper: "Goalkeeper jersey",
}

const useSetup = () =>
  useQuery({
    queryKey: ["team-orders", "setup"],
    queryFn: () => adminFetch<Setup>("team-setup"),
    retry: false,
  })

const TeamSetupPage = () => {
  const { data, error } = useSetup()

  if (!data) {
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
      <Pricing pricing={data.pricing} />
      <Jerseys roles={data.products} />
    </div>
  )
}

const FIELDS: { name: keyof TeamPricing; label: string; hint: string }[] = [
  {
    name: "min_quantity",
    label: "Smallest team order",
    hint: "Jerseys in one team order. Empty means any number.",
  },
  {
    name: "printing_charge",
    label: "Printing, per jersey",
    hint: "Added to the price of each team jersey. Empty means no charge.",
  },
  {
    name: "discount_percent",
    label: "Team discount, %",
    hint: "Off the jersey's price, before printing. Empty means none.",
  },
  {
    name: "discount_from",
    label: "Discount starts at",
    hint: "Jerseys in the team order. Empty means every team order.",
  },
]

const Pricing = ({ pricing }: { pricing: TeamPricing }) => {
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (body: TeamPricing) => adminFetch("team-setup", body),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["team-orders", "setup"] })
      toast.success("Saved. New team orders use these terms.")
    },
    onError: (error) => toast.error(error.message),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (name: string) => {
      const text = String(form.get(name) ?? "").trim()
      return text ? Number(text) : null
    }
    save.mutate({
      min_quantity: value("min_quantity"),
      printing_charge: value("printing_charge"),
      discount_percent: value("discount_percent"),
      discount_from: value("discount_from"),
    })
  }

  return (
    <Container className="px-6 py-4">
      <Heading>Team order terms</Heading>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-4">
          {FIELDS.map(({ name, label, hint }) => (
            <div key={name} className="flex flex-col gap-1">
              <Label htmlFor={name} size="small">
                {label}
              </Label>
              <Input
                id={name}
                name={name}
                type="number"
                min={0}
                max={name === "discount_percent" ? 100 : undefined}
                defaultValue={pricing[name] ?? ""}
              />
              <Hint>{hint}</Hint>
            </div>
          ))}
        </div>
        <Button
          type="submit"
          size="small"
          className="self-start"
          isLoading={save.isPending}
        >
          Save terms
        </Button>
      </form>
    </Container>
  )
}

type ProductList = {
  products: { id: string; title: string; status: string }[]
  count: number
}

const Jerseys = ({ roles }: { roles: Setup["products"] }) => {
  const client = useQueryClient()
  const [view, setView] = useState<"all" | "marked">("all")
  const [search, setSearch] = useState("")
  const [q, setQ] = useState("")
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim())
      setPage(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const marked = Object.keys(roles)
  const request = new URLSearchParams({
    fields: "id,title,status",
    order: "title",
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
    ...(q ? { q } : {}),
  })
  if (view === "marked") {
    marked.forEach((id) => request.append("id[]", id))
  }
  const { data, error } = useQuery({
    queryKey: ["team-orders", "products", request.toString()],
    queryFn: () => adminFetch<ProductList>(`products?${request}`),
    placeholderData: keepPreviousData,
    enabled: view === "all" || !!marked.length,
  })
  const list = view === "marked" && !marked.length ? undefined : data
  const ids = list?.products.map((p) => p.id) ?? []
  const allSelected = !!ids.length && ids.every((id) => selected.includes(id))
  const pageCount = Math.max(1, Math.ceil((list?.count ?? 0) / PAGE_SIZE))

  const setRole = useMutation({
    mutationFn: (role: JerseyRole | null) =>
      adminFetch("team-setup/products", { product_ids: selected, role }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["team-orders", "setup"] })
      setSelected([])
      toast.success("Saved. The store shows it within a minute.")
    },
    onError: (cause) => toast.error(cause.message),
  })
  const busy = !selected.length || setRole.isPending

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">Jerseys for team orders</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Team jerseys get an "Order for team" button in the store. Goalkeeper
            jerseys can be added to any team order.
          </Text>
        </div>
        <Input
          type="search"
          size="small"
          placeholder="Search products"
          aria-label="Search products"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
        <Tabs
          value={view}
          onValueChange={(value) => {
            setView(value as typeof view)
            setPage(0)
          }}
        >
          <Tabs.List>
            <Tabs.Trigger value="all">All products</Tabs.Trigger>
            <Tabs.Trigger value="marked">{`Marked (${marked.length})`}</Tabs.Trigger>
          </Tabs.List>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            {`${selected.length} selected`}
          </Text>
          <Button size="small" variant="secondary" disabled={busy} onClick={() => setRole.mutate("player")}>
            Team jersey
          </Button>
          <Button size="small" variant="secondary" disabled={busy} onClick={() => setRole.mutate("goalkeeper")}>
            Goalkeeper jersey
          </Button>
          <Button size="small" variant="transparent" disabled={busy} onClick={() => setRole.mutate(null)}>
            Not for teams
          </Button>
        </div>
      </div>
      {error ? (
        <Text size="small" className="px-6 py-4">
          {error.message}
        </Text>
      ) : !list?.products.length ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {list || view === "marked" ? "No products here." : "Loading…"}
        </Text>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell className="w-10">
                  <Checkbox
                    aria-label="Select this page"
                    checked={allSelected}
                    onCheckedChange={() =>
                      setSelected((current) =>
                        allSelected
                          ? current.filter((id) => !ids.includes(id))
                          : [...new Set([...current, ...ids])]
                      )
                    }
                  />
                </Table.HeaderCell>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>Team orders</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {list.products.map((product) => (
                <Table.Row key={product.id}>
                  <Table.Cell>
                    <Checkbox
                      id={product.id}
                      checked={selected.includes(product.id)}
                      onCheckedChange={(checked) =>
                        setSelected((current) =>
                          checked
                            ? [...current, product.id]
                            : current.filter((id) => id !== product.id)
                        )
                      }
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <label htmlFor={product.id} className="cursor-pointer">
                      {product.title}
                    </label>
                  </Table.Cell>
                  <Table.Cell>
                    {roles[product.id] ? (
                      <Badge
                        size="2xsmall"
                        color={roles[product.id] === "player" ? "blue" : "purple"}
                      >
                        {ROLE_LABELS[roles[product.id]]}
                      </Badge>
                    ) : (
                      "-"
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
          <Table.Pagination
            count={list.count}
            pageSize={PAGE_SIZE}
            pageIndex={page}
            pageCount={pageCount}
            canPreviousPage={page > 0}
            canNextPage={page < pageCount - 1}
            previousPage={() => setPage(page - 1)}
            nextPage={() => setPage(page + 1)}
          />
        </div>
      )}
    </Container>
  )
}

export default TeamSetupPage
