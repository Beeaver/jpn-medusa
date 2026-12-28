import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  Table,
  Tabs,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import type { Connection, PaymentList, PaymentRow } from "../../../lib/esewa/admin"
import { needsAttention } from "../../../lib/esewa/rules"
import {
  formatNpr,
  formatTime,
  PaymentBadge,
  PaymentProblem,
} from "../../lib/esewa"
import { adminFetch } from "../../lib/staff-access"

const PAGE_SIZE = 20

const EsewaPaymentsPage = () => {
  const [show, setShow] = useState("attention")
  const [page, setPage] = useState(0)
  const { data, error } = useQuery({
    queryKey: ["esewa", "list", show, page],
    queryFn: () =>
      adminFetch<PaymentList>(
        `esewa?show=${show}&offset=${page * PAGE_SIZE}`
      ),
    placeholderData: keepPreviousData,
    retry: false,
  })
  const pageCount = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))

  return (
    <div className="flex flex-col gap-3">
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading>eSewa payments</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Payments that don&apos;t match an order, and refunds to send back in
            eSewa&apos;s merchant portal.
          </Text>
        </div>
        <Tabs
          value={show}
          onValueChange={(value) => {
            setShow(value)
            setPage(0)
          }}
          className="px-6 py-3"
        >
          <Tabs.List>
            <Tabs.Trigger value="attention">
              {`To do (${data?.attention ?? 0})`}
            </Tabs.Trigger>
            <Tabs.Trigger value="all">All payments</Tabs.Trigger>
          </Tabs.List>
        </Tabs>
        {!data || !data.payments.length ? (
          <Text size="small" className="text-ui-fg-subtle px-6 py-4">
            {error
              ? error.message
              : !data
                ? "Loading…"
                : show === "all"
                  ? "No payments yet. They appear here once eSewa confirms one."
                  : "Nothing to do. Every payment matches its order."}
          </Text>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Payment</Table.HeaderCell>
                  <Table.HeaderCell>Customer</Table.HeaderCell>
                  <Table.HeaderCell>Order</Table.HeaderCell>
                  <Table.HeaderCell>What to do</Table.HeaderCell>
                  <Table.HeaderCell />
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.payments.map((payment) => (
                  <Payment key={payment.id} payment={payment} />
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
              previousPage={() => setPage(page - 1)}
              nextPage={() => setPage(page + 1)}
            />
          </div>
        )}
      </Container>
      <ConnectionCheck />
    </div>
  )
}

const Payment = ({ payment }: { payment: PaymentRow }) => {
  const client = useQueryClient()
  const prompt = usePrompt()
  const action = useMutation({
    mutationFn: (name: "check" | "resolve") =>
      adminFetch(`esewa/${encodeURIComponent(payment.id)}/${name}`, {}),
    onSuccess: async (_, name) => {
      await client.invalidateQueries({ queryKey: ["esewa"] })
      toast.success(name === "check" ? "Checked with eSewa" : "Marked as done")
    },
    onError: (error) => toast.error(error.message),
  })
  const resolve = async () => {
    const isSure = await prompt({
      title: "Mark as done?",
      description:
        "Do this after you sent the money back, or agreed on something else with the customer. The shop will not place an order for this payment any more.",
      confirmText: "Mark as done",
      variant: "confirmation",
    })
    if (isSure) {
      action.mutate("resolve")
    }
  }

  return (
    <Table.Row className="[&_td]:py-3 [&_td]:align-top">
      <Table.Cell className="whitespace-nowrap">
        <div className="flex items-center gap-2">
          <Text size="small" weight="plus">
            {formatNpr(payment.total_amount)}
          </Text>
          <PaymentBadge {...payment} />
        </div>
        <Text size="small" className="text-ui-fg-subtle">
          {`${formatTime(payment.created_at)}, code ${payment.ref_id ?? "-"}`}
        </Text>
      </Table.Cell>
      <Table.Cell className="whitespace-nowrap">
        <Text size="small">{payment.customer ?? "-"}</Text>
        <Text size="small" className="text-ui-fg-subtle">
          {payment.phone}
        </Text>
      </Table.Cell>
      <Table.Cell>
        {payment.order_id ? (
          <Link
            to={`/orders/${payment.order_id}`}
            className="text-ui-fg-interactive"
          >
            {`#${payment.order_number}`}
          </Link>
        ) : (
          "None"
        )}
      </Table.Cell>
      <Table.Cell className="min-w-64 whitespace-normal">
        <PaymentProblem payment={payment} />
      </Table.Cell>
      <Table.Cell>
        {needsAttention(payment) && (
          <div className="flex justify-end gap-2 whitespace-nowrap">
            <Button
              size="small"
              variant="transparent"
              disabled={action.isPending}
              onClick={() => action.mutate("check")}
            >
              Check again
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={action.isPending}
              onClick={resolve}
            >
              Mark as done
            </Button>
          </div>
        )}
      </Table.Cell>
    </Table.Row>
  )
}

/** Tells test from live, and whether this server can reach eSewa. */
const ConnectionCheck = () => {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["esewa-connection"],
    queryFn: () => adminFetch<Connection>("esewa/connection"),
    retry: false,
  })
  const failure = error?.message ?? data?.error
  return (
    <Container className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <Heading level="h2">Connection</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {data &&
            `${
              data.environment === "live"
                ? "Live, with real money"
                : "Test, no real money"
            }. Merchant ${data.product_code}. `}
          {isFetching
            ? "Asking eSewa…"
            : failure
              ? `eSewa does not answer: ${failure}`
              : `eSewa answers in ${data?.ms} ms.`}
        </Text>
      </div>
      <Button
        size="small"
        variant="secondary"
        disabled={isFetching}
        onClick={() => refetch()}
      >
        Test again
      </Button>
    </Container>
  )
}

export const config = defineRouteConfig({ label: "eSewa payments" })

export default EsewaPaymentsPage
