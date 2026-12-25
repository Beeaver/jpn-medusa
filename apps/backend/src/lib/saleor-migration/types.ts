export const STEPS = [
  "channels",
  "categories",
  "collections",
  "products",
  "stock",
  "images",
  "customers",
  "orders",
  "archive",
  "verify",
] as const

export type StepName = (typeof STEPS)[number]

export type EntryKind =
  | "category"
  | "collection"
  | "product"
  | "variant"
  | "image"
  | "customer"
  | "order"

export type ConnectionInput = {
  host: string
  port: number
  database: string
  user: string
  password: string
  /** off: plain. verify: TLS with a trusted certificate. no-verify: TLS only. */
  ssl: "off" | "verify" | "no-verify"
}

export type MigrationSettings = {
  /** Slugs of the Saleor channels to import. */
  channels: string[]
  /** Saleor warehouse id -> Medusa stock location id, "new" or "skip". */
  warehouses: Record<string, string>
  /** Address that Saleor's image paths are added to. */
  mediaBaseUrl: string
  /** How many months of orders to import. */
  orderMonths: number
}

export type Issue = {
  level: "error" | "warning"
  message: string
  /** Which item it is about. Never a customer's name or email. */
  ref?: string
}

export type Check = {
  label: string
  expected: string
  actual: string
  ok: boolean
}

export type StepState = {
  status: "idle" | "queued" | "running" | "done" | "failed" | "stopped"
  total: number
  created: number
  updated: number
  unchanged: number
  failed: number
  /** What the step is doing now. */
  note?: string
  /** Why the whole step stopped. */
  error?: string
  issues: Issue[]
  /** Issues beyond the ones kept in `issues`. */
  moreIssues: number
  checks?: Check[]
  startedAt?: string
  finishedAt?: string
}

export type SaleorChannel = {
  id: string
  name: string
  slug: string
  currency: string
  country: string
  isActive: boolean
}

export type SaleorWarehouse = {
  id: string
  name: string
  slug: string
  street: string
  city: string
  country: string
  /** Slugs of the channels that sell from this warehouse. */
  channels: string[]
}

export type Overview = {
  checkedAt: string
  /** Newest order and product change, to tell a live database from an old copy. */
  latestOrderAt: string | null
  latestProductChangeAt: string | null
  channels: (SaleorChannel & { products: number; orders: number })[]
  warehouses: (SaleorWarehouse & { variants: number })[]
  counts: { kind: EntryKind; label: string; total: number; migrated: number }[]
  /** Staff groups limited to channels, for setting up access in Medusa. */
  staffGroups: { name: string; channels: string[]; members: number }[]
  notes: string[]
}

/** The run was stopped by someone. */
export class StoppedError extends Error {
  constructor() {
    super("Stopped")
  }
}

/** A problem to show as it is; other errors may hold internals. */
export class MigrationError extends Error {}
