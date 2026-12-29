/**
 * Temporary page for the move from Saleor. See README, "Saleor migration", for
 * how to remove it.
 */
import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Checkbox,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Select,
  StatusBadge,
  Table,
  Text,
  toast,
  Toaster,
  usePrompt,
} from "@medusajs/ui"
import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react"
import type {
  MigrationSettings,
  Overview,
  StepName,
  StepState,
} from "../../../lib/saleor-migration/types"

declare const __BACKEND_URL__: string | undefined

type PageState = {
  connection: {
    host: string
    port: number
    database: string
    user: string
    connectedAt: string
  } | null
  running: boolean
  settings: MigrationSettings | null
  overview: Overview | null
  steps: Partial<Record<StepName, StepState>>
  locations: { id: string; name: string }[]
  image_storage: "local" | "s3"
}

const STEPS: { name: StepName; title: string; about: string }[] = [
  {
    name: "channels",
    title: "Channels",
    about: "Sales channels, regions and the stores they sell from",
  },
  { name: "categories", title: "Categories", about: "The category tree, same addresses" },
  { name: "collections", title: "Collections", about: "Published collections, same addresses" },
  {
    name: "products",
    title: "Products",
    about: "Products, sizes and prices, each in its own channels",
  },
  { name: "stock", title: "Stock", about: "What can still be sold, per store" },
  { name: "images", title: "Images", about: "Copies product images into Medusa" },
  {
    name: "customers",
    title: "Customers",
    about: "Accounts and addresses; old passwords keep working",
  },
  {
    name: "orders",
    title: "Orders",
    about: "Orders with their channel, payment methods, payments and fulfillments. Sets stock aside for the ones still open. Sends no emails and moves no money",
  },
  {
    name: "archive",
    title: "Everything else",
    about:
      "Order timelines, payment attempts, product attributes, vouchers and all other Saleor data, without passwords and keys. See Saleor archive in the menu",
  },
  { name: "verify", title: "Check", about: "Compares Saleor and Medusa" },
]

async function request(path = "", method = "GET", body?: unknown): Promise<PageState> {
  const base = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/"
  const response = await fetch(
    `${base.replace(/\/+$/, "")}/admin/saleor-migration${path}`,
    {
      method,
      credentials: "include",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }
  )
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.message || "The server did not answer as expected. Try again.")
  }
  return data
}

const number = (value: number) => value.toLocaleString("en-US")
const date = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "unknown"

const SaleorMigrationPage = () => {
  const [state, setState] = useState<PageState>()
  const [loadError, setLoadError] = useState<string>()
  const [busy, setBusy] = useState<string>()

  const load = useCallback(async () => {
    try {
      setState(await request())
      setLoadError(undefined)
    } catch (error) {
      setLoadError((error as Error).message)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!state?.running) {
      return
    }
    const timer = setInterval(() => void load(), 1500)
    return () => clearInterval(timer)
  }, [state?.running, load])

  /** Runs an action, shows its new state, and says what went wrong if it fails. */
  const act = async (name: string, action: () => Promise<PageState>): Promise<string | undefined> => {
    setBusy(name)
    try {
      setState(await action())
    } catch (error) {
      return (error as Error).message
    } finally {
      setBusy(undefined)
    }
  }

  if (!state) {
    return (
      <Container>
        <Text>{loadError ?? "Loading…"}</Text>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-col gap-y-1">
        <Heading>Move from Saleor</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Copies the live shop into Medusa. Saleor is only read, never changed. You can run any
          step again: items already migrated are updated or skipped, not added twice.
        </Text>
        {loadError && (
          <Text size="small" className="text-ui-fg-error" role="alert">
            {loadError}
          </Text>
        )}
      </Container>
      <Connection state={state} busy={busy} act={act} />
      {(state.connection || state.overview) && (
        <OverviewSection state={state} busy={busy} act={act} />
      )}
      {state.settings && <Run state={state} busy={busy} act={act} />}
      <Toaster />
    </div>
  )
}

type SectionProps = {
  state: PageState
  busy?: string
  act: (name: string, action: () => Promise<PageState>) => Promise<string | undefined>
}

const Section = ({
  title,
  about,
  actions,
  children,
}: {
  title: string
  about: string
  actions?: ReactNode
  children?: ReactNode
}) => (
  <Container className="divide-y p-0">
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
      <div>
        <Heading level="h2">{title}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {about}
        </Text>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </Container>
)

const Field = ({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: ReactNode
}) => (
  <div className="flex flex-col gap-y-1">
    <Label htmlFor={id} size="small" weight="plus">
      {label}
    </Label>
    {children}
    {hint && <Hint>{hint}</Hint>}
  </div>
)

const EMPTY = { host: "", port: "5432", database: "", user: "", password: "", ssl: "off" }

const Connection = ({ state, busy, act }: SectionProps) => {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState<string>()
  const set = (values: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...values }))

  // A whole connection address pasted into the host field fills in the rest.
  const setHost = (value: string) => {
    if (!/^postgres(ql)?:\/\//.test(value.trim())) {
      return set({ host: value })
    }
    try {
      const url = new URL(value.trim().replace(/^postgres(ql)?:/, "http:"))
      set({
        host: url.hostname,
        port: url.port || "5432",
        database: decodeURIComponent(url.pathname.slice(1)),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
      })
    } catch {
      set({ host: value })
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(undefined)
    const problem = await act("connect", () => request("/connection", "POST", form))
    if (problem) {
      setError(problem)
      return
    }
    setForm(EMPTY)
    const failed = await act("check", () => request("/overview", "POST"))
    if (failed) {
      toast.error(failed)
    }
  }

  if (state.connection) {
    const { user, host, port, database, connectedAt } = state.connection
    return (
      <Section
        title="1. Saleor database"
        about={`${user}@${host}:${port}/${database}, since ${date(connectedAt)}`}
        actions={
          <>
            <StatusBadge color="green">Connected, read only</StatusBadge>
            <Button
              variant="secondary"
              size="small"
              disabled={state.running || !!busy}
              onClick={async () => {
                const problem = await act("disconnect", () => request("/connection", "DELETE"))
                if (problem) {
                  toast.error(problem)
                }
              }}
            >
              Disconnect and forget
            </Button>
          </>
        }
      />
    )
  }

  return (
    <Section
      title="1. Saleor database"
      about="The details stay in the server's memory only. They are forgotten when you disconnect, when the server restarts, or after 8 hours without use."
      actions={<StatusBadge color="grey">Not connected</StatusBadge>}
    >
      <form onSubmit={submit} autoComplete="off" className="flex flex-col gap-y-4 px-6 py-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field
            id="host"
            label="Host"
            hint="You can paste a whole postgres:// address here to fill in every field."
          >
            <Input
              id="host"
              autoComplete="off"
              value={form.host}
              onChange={(e) => setHost(e.target.value)}
            />
          </Field>
          <Field id="port" label="Port">
            <Input
              id="port"
              inputMode="numeric"
              value={form.port}
              onChange={(e) => set({ port: e.target.value })}
            />
          </Field>
          <Field id="database" label="Database">
            <Input
              id="database"
              autoComplete="off"
              value={form.database}
              onChange={(e) => set({ database: e.target.value })}
            />
          </Field>
          <Field id="ssl" label="Encryption">
            <Select value={form.ssl} onValueChange={(ssl) => set({ ssl })}>
              <Select.Trigger id="ssl">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="off">Off (same private network)</Select.Item>
                <Select.Item value="verify">On</Select.Item>
                <Select.Item value="no-verify">On, without a certificate check</Select.Item>
              </Select.Content>
            </Select>
          </Field>
          <Field id="user" label="User">
            <Input
              id="user"
              autoComplete="off"
              value={form.user}
              onChange={(e) => set({ user: e.target.value })}
            />
          </Field>
          <Field id="password" label="Password">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => set({ password: e.target.value })}
            />
          </Field>
        </div>
        {error && (
          <Text size="small" className="text-ui-fg-error" role="alert">
            {error}
          </Text>
        )}
        <div>
          <Button type="submit" isLoading={busy === "connect" || busy === "check"}>
            Connect and check
          </Button>
        </div>
      </form>
    </Section>
  )
}

const OverviewSection = ({ state, busy, act }: SectionProps) => {
  const { overview, connection, running } = state
  const check = async () => {
    const problem = await act("check", () => request("/overview", "POST"))
    if (problem) {
      toast.error(problem)
    }
  }
  return (
    <Section
      title="2. What will be imported"
      about={
        overview
          ? `Checked ${date(overview.checkedAt)}. Checking imports nothing.`
          : "Reads Saleor and counts what is there. Imports nothing."
      }
      actions={
        connection && (
          <Button
            variant="secondary"
            size="small"
            onClick={check}
            disabled={running || !!busy}
            isLoading={busy === "check"}
          >
            {overview ? "Check again" : "Check Saleor"}
          </Button>
        )
      }
    >
      {overview && (
        <>
          <div className="px-6 py-4">
            <Text size="small">
              Newest order in this database: <strong>{date(overview.latestOrderAt)}</strong>. If
              that isn't recent, this is an old copy and not the live shop.
            </Text>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell />
                  <Table.HeaderCell className="text-right">In Saleor</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">Already migrated</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">New</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {overview.counts.map((c) => (
                  <Table.Row key={c.kind}>
                    <Table.Cell>{c.label}</Table.Cell>
                    <Table.Cell className="text-right">{number(c.total)}</Table.Cell>
                    <Table.Cell className="text-right">{number(c.migrated)}</Table.Cell>
                    <Table.Cell className="text-right">{number(c.total - c.migrated)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
          {overview.notes.length > 0 && (
            <div className="px-6 py-4">
              <Text size="small" weight="plus">
                Good to know
              </Text>
              <ul className="list-disc pl-5">
                {overview.notes.map((note) => (
                  <li key={note}>
                    <Text size="small" className="text-ui-fg-subtle">
                      {note}
                    </Text>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {overview.staffGroups.length > 0 && (
            <div className="px-6 py-4">
              <Text size="small" weight="plus">
                Staff limited to a channel in Saleor
              </Text>
              {overview.staffGroups.map((group) => (
                <Text key={group.name} size="small" className="text-ui-fg-subtle">
                  {group.name}: {group.channels.join(", ") || "no channel"} ({group.members}{" "}
                  {group.members === 1 ? "person" : "people"})
                </Text>
              ))}
              <Hint>Staff accounts aren't imported. Set up their access in Medusa.</Hint>
            </div>
          )}
          {state.settings && (
            <Settings
              // A new check may have changed what there is to choose from.
              key={overview.checkedAt}
              state={state}
              busy={busy}
              act={act}
            />
          )}
        </>
      )}
    </Section>
  )
}

const Settings = ({ state, busy, act }: SectionProps) => {
  const overview = state.overview!
  const [form, setForm] = useState({
    ...state.settings!,
    orderMonths: String(state.settings!.orderMonths),
  })
  const [error, setError] = useState<string>()
  const disabled = !state.connection || state.running
  const saved = { ...state.settings!, orderMonths: String(state.settings!.orderMonths) }
  const changed = JSON.stringify(form) !== JSON.stringify(saved)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setError(undefined)
    const problem = await act("save", () => request("/settings", "POST", form))
    problem ? setError(problem) : toast.success("Settings saved")
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-y-5 px-6 py-4">
      <fieldset disabled={disabled} className="flex flex-col gap-y-2">
        <legend>
          <Text size="small" weight="plus">
            Channels to import
          </Text>
        </legend>
        {overview.channels.map((channel) => (
          <div key={channel.id} className="flex items-center gap-x-2">
            <Checkbox
              id={`channel-${channel.slug}`}
              disabled={disabled}
              checked={form.channels.includes(channel.slug)}
              onCheckedChange={(checked) =>
                setForm((f) => ({
                  ...f,
                  channels: checked
                    ? [...f.channels, channel.slug]
                    : f.channels.filter((slug) => slug !== channel.slug),
                }))
              }
            />
            <Label htmlFor={`channel-${channel.slug}`} size="small">
              {channel.name} ({channel.slug}), {channel.currency.toUpperCase()}
            </Label>
            <Text size="small" className="text-ui-fg-subtle">
              {number(channel.products)} products, {number(channel.orders)} orders
            </Text>
            {!channel.isActive && <Badge size="2xsmall">Switched off</Badge>}
          </div>
        ))}
      </fieldset>

      <div className="flex flex-col gap-y-2">
        <Text size="small" weight="plus">
          Where each Saleor warehouse's stock goes
        </Text>
        {overview.warehouses.map((warehouse) => (
          <div
            key={warehouse.id}
            className="grid grid-cols-1 items-center gap-2 md:grid-cols-2"
          >
            <Label htmlFor={`warehouse-${warehouse.id}`} size="small">
              {warehouse.name}
              <span className="text-ui-fg-subtle">
                {" "}
                {number(warehouse.variants)} sizes in stock, sells to{" "}
                {warehouse.channels.join(", ") || "no channel"}
              </span>
            </Label>
            <Select
              disabled={disabled}
              value={form.warehouses[warehouse.id] ?? "skip"}
              onValueChange={(value) =>
                setForm((f) => ({
                  ...f,
                  warehouses: { ...f.warehouses, [warehouse.id]: value },
                }))
              }
            >
              <Select.Trigger id={`warehouse-${warehouse.id}`}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {state.locations.map((location) => (
                  <Select.Item key={location.id} value={location.id}>
                    {location.name}
                  </Select.Item>
                ))}
                <Select.Item value="new">New stock location (no delivery options yet)</Select.Item>
                <Select.Item value="skip">Don't import its stock</Select.Item>
              </Select.Content>
            </Select>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="media"
          label="Image address"
          hint="Where Saleor's product images are served from. Saving loads three of them as a test."
        >
          <Input
            id="media"
            type="url"
            required
            disabled={disabled}
            placeholder="https://"
            value={form.mediaBaseUrl}
            onChange={(e) => setForm((f) => ({ ...f, mediaBaseUrl: e.target.value }))}
          />
        </Field>
        <Field id="months" label="Months of orders">
          <Input
            id="months"
            type="number"
            min={1}
            max={240}
            required
            disabled={disabled}
            value={form.orderMonths}
            onChange={(e) => setForm((f) => ({ ...f, orderMonths: e.target.value }))}
          />
        </Field>
      </div>
      {error && (
        <Text size="small" className="text-ui-fg-error" role="alert">
          {error}
        </Text>
      )}
      <div className="flex items-center gap-x-3">
        <Button
          type="submit"
          variant="secondary"
          disabled={disabled || !!busy}
          isLoading={busy === "save"}
        >
          Save settings
        </Button>
        {changed && (
          <Text size="small" className="text-ui-fg-subtle">
            Not saved yet. The import uses the saved settings.
          </Text>
        )}
      </div>
    </form>
  )
}

const Run = ({ state, busy, act }: SectionProps) => {
  const prompt = usePrompt()
  const { connection, running, steps } = state

  const start = async (names: StepName[], description: string) => {
    const confirmed = await prompt({
      title: names.length > 1 ? "Run every step?" : "Run this step?",
      description,
      confirmText: "Run",
      variant: "confirmation",
    })
    if (!confirmed) {
      return
    }
    const problem = await act("run", () => request("/runs", "POST", { steps: names }))
    if (problem) {
      toast.error(problem)
    }
  }
  const effect =
    "This changes this Medusa store's data. Saleor is only read. Items already migrated are updated or skipped, not added twice."

  return (
    <Section
      title="3. Import"
      about="The steps run in this order. If one stops, fix the cause and run it again."
      actions={
        running ? (
          <Button
            variant="danger"
            size="small"
            isLoading={busy === "stop"}
            onClick={() => void act("stop", () => request("/runs", "DELETE"))}
          >
            Stop after this item
          </Button>
        ) : (
          <Button
            size="small"
            disabled={!connection || !!busy}
            onClick={() => void start(STEPS.map((s) => s.name), effect)}
          >
            Run all steps
          </Button>
        )
      }
    >
      {!connection && (
        <div className="px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            Connect to Saleor to run steps.
          </Text>
        </div>
      )}
      <ol>
        {STEPS.map((step, index) => (
          <Step
            key={step.name}
            index={index + 1}
            title={step.title}
            about={
              step.name === "images" && state.image_storage === "local"
                ? `${step.about}. S3 isn't set up, so they go on the server's disk`
                : step.about
            }
            state={steps[step.name]}
            disabled={!connection || running || !!busy}
            onRun={() => void start([step.name], `${step.about}. ${effect}`)}
          />
        ))}
      </ol>
    </Section>
  )
}

const STATUS: Record<
  StepState["status"],
  { label: string; color: "green" | "red" | "orange" | "blue" | "grey" }
> = {
  idle: { label: "Not run yet", color: "grey" },
  queued: { label: "Waiting", color: "grey" },
  running: { label: "Running", color: "blue" },
  done: { label: "Done", color: "green" },
  failed: { label: "Failed", color: "red" },
  stopped: { label: "Stopped", color: "orange" },
}

const Step = ({
  index,
  title,
  about,
  state,
  disabled,
  onRun,
}: {
  index: number
  title: string
  about: string
  state?: StepState
  disabled: boolean
  onRun: () => void
}) => {
  const status = state?.status ?? "idle"
  const checksFailed = state?.checks?.some((c) => !c.ok)
  const { label, color } =
    status === "done" && (state!.failed > 0 || checksFailed)
      ? { label: "Done, with problems", color: "orange" as const }
      : STATUS[status]
  const handled = state
    ? state.created + state.updated + state.unchanged + state.failed
    : 0
  const percent = state?.total ? Math.min(100, Math.round((handled / state.total) * 100)) : 0

  return (
    <li className="flex flex-col gap-y-2 border-b px-6 py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Text weight="plus">
            {index}. {title}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {about}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge color={color}>{label}</StatusBadge>
          <Button variant="secondary" size="small" disabled={disabled} onClick={onRun}>
            {status === "failed" || status === "stopped"
              ? "Retry"
              : status === "done"
                ? "Run again"
                : "Run"}
          </Button>
        </div>
      </div>
      {status === "running" && (
        <div
          role="progressbar"
          aria-label={title}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="bg-ui-bg-component h-1.5 w-full overflow-hidden rounded-full"
        >
          <div
            className="bg-ui-fg-interactive h-full transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {state && status !== "idle" && status !== "queued" && (
        <Text size="small" className="text-ui-fg-subtle">
          {state.checks
            ? `${state.checks.filter((c) => c.ok).length} of ${state.checks.length} checks passed`
            : `${number(handled)} of ${number(Math.max(state.total, handled))}: ${number(state.created)} new, ${number(state.updated)} updated, ${number(state.unchanged)} unchanged, ${number(state.failed)} failed`}
          {state.finishedAt && `. Finished ${date(state.finishedAt)}`}
        </Text>
      )}
      {state?.error && (
        <Text size="small" className="text-ui-fg-error" role="alert">
          {state.error}
        </Text>
      )}
      {state?.checks && (
        <ul>
          {state.checks.map((check) => (
            <li key={check.label}>
              <Text size="small" className={check.ok ? "text-ui-fg-subtle" : "text-ui-fg-error"}>
                {check.ok ? "✓" : "✗"} {check.label}: {check.actual}
                {!check.ok && `, expected ${check.expected}`}
              </Text>
            </li>
          ))}
        </ul>
      )}
      {state && state.issues.length > 0 && (
        <details>
          <summary className="cursor-pointer">
            <Text as="span" size="small" weight="plus">
              {state.issues.length + state.moreIssues === 1
                ? "1 message"
                : `${number(state.issues.length + state.moreIssues)} messages`}
            </Text>
          </summary>
          <ul className="mt-2 max-h-80 overflow-y-auto">
            {state.issues.map((issue, i) => (
              <li key={i}>
                <Text
                  size="small"
                  className={issue.level === "error" ? "text-ui-fg-error" : "text-ui-fg-subtle"}
                >
                  {issue.ref && <strong>{issue.ref}: </strong>}
                  {issue.message}
                </Text>
              </li>
            ))}
            {state.moreIssues > 0 && (
              <li>
                <Text size="small">and {number(state.moreIssues)} more</Text>
              </li>
            )}
          </ul>
        </details>
      )}
    </li>
  )
}

export const config = defineRouteConfig({
  label: "Move from Saleor",
})

export default SaleorMigrationPage
