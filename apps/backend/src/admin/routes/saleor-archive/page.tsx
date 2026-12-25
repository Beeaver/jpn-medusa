/** Everything Saleor knew, table by table. Stays after the migration page goes. */
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Button, Container, Heading, Input, Select, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { FormEvent, useState } from "react"
import { text, words } from "../../lib/saleor-history"
import { adminFetch } from "../../lib/staff-access"

type Row = { id: string; data: Record<string, unknown> }

/** "order_orderline" as "Order line", "payment_transaction" as "Payment transaction". */
const tableName = (table: string) => {
  const [area, ...rest] = table.split("_")
  const name = rest.join(" ")
  return words(`${area} ${name.startsWith(area) ? name.slice(area.length) : name}`.trim())
}

const show = (value: unknown) =>
  typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)

const isEmpty = (value: unknown) =>
  value === null ||
  value === "" ||
  (typeof value === "object" && Object.keys(value as object).length === 0)

/** The first few values that tell a row apart. */
const summary = ({ data }: Row) =>
  ["number", "name", "slug", "type", "email", "user_email", "code", "gateway", "date", "created_at"]
    .map((key) => text(data[key]))
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ")

const SaleorArchivePage = () => {
  const [table, setTable] = useState("order_order")
  const [search, setSearch] = useState("")
  const [offset, setOffset] = useState(0)
  const tables = useQuery({
    queryKey: ["saleor-archive"],
    queryFn: () => adminFetch<{ tables: { table: string; rows: number }[] }>("saleor-archive"),
  })
  const rows = useQuery({
    queryKey: ["saleor-archive", table, search, offset],
    queryFn: () =>
      adminFetch<{ rows: Row[]; count: number; limit: number }>(
        `saleor-archive/${encodeURIComponent(table)}?${new URLSearchParams({ q: search, offset: String(offset) })}`
      ),
  })
  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSearch(String(new FormData(event.currentTarget).get("q") ?? ""))
    setOffset(0)
  }
  const error = tables.error ?? rows.error
  const count = rows.data?.count ?? 0
  const limit = rows.data?.limit ?? 50

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading>Saleor archive</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          A copy of the old shop's data, to look things up. Passwords and keys were left out.
        </Text>
      </div>
      <form onSubmit={find} className="flex flex-wrap items-center gap-2 px-6 py-4">
        <div className="w-80">
          <Select
            size="small"
            value={table}
            onValueChange={(value) => {
              setTable(value)
              setOffset(0)
            }}
          >
            <Select.Trigger aria-label="Kind of data">
              <Select.Value placeholder="Choose" />
            </Select.Trigger>
            <Select.Content>
              {(tables.data?.tables ?? []).map((t) => (
                <Select.Item key={t.table} value={t.table}>
                  {tableName(t.table)} ({t.rows.toLocaleString()})
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <Input name="q" type="search" size="small" placeholder="Order number, name, email…" aria-label="Search" />
        <Button type="submit" size="small" variant="secondary">
          Search
        </Button>
      </form>
      {error && (
        <Text size="small" className="text-ui-fg-error px-6 py-4" role="alert">
          {error.message}
        </Text>
      )}
      {rows.data && !count && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {search
            ? "Nothing found here."
            : 'Nothing here yet. It fills when "Everything else" runs under Move from Saleor.'}
        </Text>
      )}
      {(rows.data?.rows ?? []).map((row) => (
        <details key={row.id} className="px-6 py-3">
          <summary className="cursor-pointer">
            <Text as="span" size="small">
              {summary(row) || row.id}
            </Text>
          </summary>
          <dl className="mt-3 grid grid-cols-[1fr_3fr] gap-x-4 gap-y-1">
            {Object.entries(row.data)
              .filter(([, value]) => !isEmpty(value))
              .map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="txt-compact-small text-ui-fg-subtle break-words">{words(key)}</dt>
                  <dd className="txt-compact-small min-w-0 whitespace-pre-wrap break-words">
                    {show(value)}
                  </dd>
                </div>
              ))}
          </dl>
        </details>
      ))}
      {count > limit && (
        <div className="flex items-center justify-between px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {offset + 1} to {Math.min(offset + limit, count)} of {count.toLocaleString()}
          </Text>
          <div className="flex gap-2">
            <Button size="small" variant="secondary" disabled={!offset} onClick={() => setOffset(offset - limit)}>
              Previous
            </Button>
            <Button size="small" variant="secondary" disabled={offset + limit >= count} onClick={() => setOffset(offset + limit)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Saleor archive",
})

export default SaleorArchivePage
