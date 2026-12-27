import {
  Checkbox,
  Container,
  Heading,
  Input,
  Table,
  Tabs,
  Text,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ReactNode, useEffect, useState } from "react"
import { adminFetch } from "./staff-access"

const PAGE_SIZE = 20

type ProductList = {
  products: { id: string; title: string; status: string }[]
  count: number
}

type ProductPickerProps = {
  title: string
  description: string
  /** Ids of the products that already have a setting. */
  marked: string[]
  /** Heading of the column that shows a product's setting. */
  column: string
  setting: (productId: string) => ReactNode
  /** Buttons for the chosen products. `clear` empties the choice. */
  actions: (selected: string[], clear: () => void) => ReactNode
}

/** Searches the products and applies a setting to several at once. */
export const ProductPicker = ({
  title,
  description,
  marked,
  column,
  setting,
  actions,
}: ProductPickerProps) => {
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
    queryKey: ["product-picker", request.toString()],
    queryFn: () => adminFetch<ProductList>(`products?${request}`),
    placeholderData: keepPreviousData,
    enabled: view === "all" || !!marked.length,
  })
  const list = view === "marked" && !marked.length ? undefined : data
  const ids = list?.products.map((p) => p.id) ?? []
  const allSelected = !!ids.length && ids.every((id) => selected.includes(id))
  const pageCount = Math.max(1, Math.ceil((list?.count ?? 0) / PAGE_SIZE))

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">{title}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {description}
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
          {actions(selected, () => setSelected([]))}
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
                          : [...new Set([...current, ...ids])],
                      )
                    }
                  />
                </Table.HeaderCell>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>{column}</Table.HeaderCell>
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
                            : current.filter((id) => id !== product.id),
                        )
                      }
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <label htmlFor={product.id} className="cursor-pointer">
                      {product.title}
                    </label>
                  </Table.Cell>
                  <Table.Cell>{setting(product.id) ?? "-"}</Table.Cell>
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
