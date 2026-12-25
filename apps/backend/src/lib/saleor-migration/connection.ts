/**
 * The connection to the Saleor database. Credentials live only in this
 * process's memory: they are never written to the database, a log or a
 * response, and are dropped on disconnect, on restart, or after 8 idle hours.
 *
 * Every query runs in a READ ONLY transaction, so Postgres itself refuses any
 * write to the live store.
 */
import { Pool } from "@medusajs/framework/pg"
import { ConnectionInput, MigrationError } from "./types"

const IDLE_MS = 8 * 60 * 60 * 1000
const STATEMENT_TIMEOUT_MS = 60_000

const REQUIRED_TABLES = [
  "channel_channel",
  "product_product",
  "product_productvariant",
  "product_productchannellisting",
  "product_productvariantchannellisting",
  "product_category",
  "account_user",
  "order_order",
  "warehouse_stock",
]

type Row = Record<string, any>

export class SaleorDatabase {
  private columns = new Map<string, Set<string>>()

  private constructor(private pool: Pool) {}

  static async open(input: ConnectionInput): Promise<SaleorDatabase> {
    const pool = new Pool({
      host: input.host,
      port: input.port,
      database: input.database,
      user: input.user,
      password: input.password,
      ssl:
        input.ssl === "off"
          ? false
          : { rejectUnauthorized: input.ssl === "verify" },
      // Few connections, so the live store keeps its own.
      max: 2,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      application_name: "medusa-saleor-import",
    })
    // Without a listener, a dropped idle connection would end the process.
    pool.on("error", () => {})

    const db = new SaleorDatabase(pool)
    try {
      await db.loadColumns()
    } catch (error) {
      await db.close()
      throw error instanceof MigrationError
        ? error
        : new MigrationError(explainConnectionError(error, input))
    }
    return db
  }

  async query<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const client = await this.pool.connect()
    let failure: Error | undefined
    try {
      await client.query("BEGIN TRANSACTION READ ONLY")
      await client.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`)
      const { rows } = await client.query(sql, params)
      await client.query("COMMIT")
      return rows as T[]
    } catch (error) {
      failure = error as Error
      throw error
    } finally {
      // A failed connection is closed rather than reused.
      client.release(failure)
    }
  }

  has(table: string, column?: string): boolean {
    const columns = this.columns.get(table)
    return !!columns && (!column || columns.has(column))
  }

  /** Every table this user may read, with its columns. */
  tables(): [string, string[]][] {
    return [...this.columns].map(([table, columns]) => [table, [...columns]])
  }

  /**
   * SQL for the first of these columns that exists. Saleor renamed some
   * between versions (created -> created_at, for one).
   */
  column(alias: string, table: string, names: string[], fallback = "NULL"): string {
    const name = names.find((n) => this.has(table, n))
    return name ? `${alias}."${name}"` : fallback
  }

  async close(): Promise<void> {
    await this.pool.end().catch(() => {})
  }

  private async loadColumns(): Promise<void> {
    const rows = await this.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = current_schema()`
    )
    for (const row of rows) {
      const columns = this.columns.get(row.table_name) ?? new Set()
      columns.add(row.column_name)
      this.columns.set(row.table_name, columns)
    }
    const missing = REQUIRED_TABLES.filter((table) => !this.has(table))
    if (missing.length) {
      throw new MigrationError(
        `Connected, but this user can't see a Saleor store here. Missing tables: ${missing.join(", ")}`
      )
    }
  }
}

function explainConnectionError(error: any, input: ConnectionInput): string {
  switch (error?.code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return `The Medusa server can't find the host "${input.host}". An internal Dokploy host name works only when both services share a network.`
    case "ECONNREFUSED":
      return `Nothing accepts connections at ${input.host}:${input.port}. Check the port.`
    case "ETIMEDOUT":
    case "EHOSTUNREACH":
    case "ENETUNREACH":
      return `${input.host}:${input.port} did not answer. A firewall or a separate network may be in the way.`
    case "28P01":
    case "28000":
      return "The database refused this user name and password."
    case "3D000":
      return `There is no database called "${input.database}" on that server.`
    case "42501":
      return "This user isn't allowed to read the database."
    case "53300":
      return "The database has no free connections. Try again in a minute."
  }
  const message = String(error?.message ?? "")
  if (/timeout/i.test(message)) {
    return `${input.host}:${input.port} did not answer within 10 seconds. A firewall or a separate network may be in the way.`
  }
  if (/does not support SSL/i.test(message)) {
    return "This database doesn't use TLS. Set encryption to Off."
  }
  if (/certificate|self.signed/i.test(message)) {
    return "The database's certificate isn't trusted. Choose encryption without a certificate check if you trust this network."
  }
  return "Couldn't connect to the database. Check the details and try again."
}

export type ConnectionInfo = {
  host: string
  port: number
  database: string
  user: string
  connectedAt: string
}

let current: { db: SaleorDatabase; info: ConnectionInfo } | undefined
let idleTimer: NodeJS.Timeout | undefined

export async function connect(input: ConnectionInput): Promise<ConnectionInfo> {
  const db = await SaleorDatabase.open(input)
  await disconnect()
  const info = {
    host: input.host,
    port: input.port,
    database: input.database,
    user: input.user,
    connectedAt: new Date().toISOString(),
  }
  current = { db, info }
  touch()
  return info
}

export async function disconnect(): Promise<void> {
  const previous = current
  current = undefined
  clearTimeout(idleTimer)
  await previous?.db.close()
}

export function connectionInfo(): ConnectionInfo | undefined {
  return current?.info
}

export function requireDatabase(): SaleorDatabase {
  if (!current) {
    throw new MigrationError("Connect to the Saleor database first.")
  }
  touch()
  return current.db
}

/** Restarts the idle countdown. A long run calls it as it goes. */
export function touch(): void {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => void disconnect(), IDLE_MS)
  idleTimer.unref()
}
