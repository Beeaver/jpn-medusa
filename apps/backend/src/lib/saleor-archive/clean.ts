/** Which Saleor tables and values may be archived. */

/** Framework records, sign-ins, queues, and carts that were never ordered. */
const SKIPPED_TABLES =
  /^(django_|auth_|authtoken_|permission_|celery|django_celery|schedulers_|thumbnail_|csv_|webhook_|core_event|checkout_|account_user_user_permissions|app_app(token|installation|extension|webhook))/

const SECRET =
  /pass(word|wd|phrase)|secret|credential|token|jwks?|signature|authorization|(api|private|public|encryption|merchant|access|auth)[-_ ]?key/i

/** Search indexes repeat the rest of the row. */
const DERIVED = /^search_(document|vector|index_dirty)$/

/** Tables of settings, where any private value may be a key. */
const SETTINGS_TABLES = /^(app|plugins|site)_/

export const isArchivedTable = (table: string) => !SKIPPED_TABLES.test(table)

/** Columns left behind in Saleor. */
export function droppedColumns(table: string, columns: Iterable<string>): string[] {
  return [...columns].filter((column) => {
    // The gateway's own number for a payment, which staff look payments up by.
    if (column === "token" && table.startsWith("payment_")) {
      return false
    }
    return (
      SECRET.test(column) ||
      DERIVED.test(column) ||
      (SETTINGS_TABLES.test(table) && ["configuration", "private_metadata"].includes(column))
    )
  })
}

/** Removes secrets from inside JSON values, also JSON that was saved as text. */
export function withoutSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutSecrets)
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET.test(key))
        .map(([key, v]) => [key, withoutSecrets(v)])
    )
  }
  if (typeof value === "string" && /^\s*[[{]/.test(value)) {
    try {
      return withoutSecrets(JSON.parse(value))
    } catch {
      return value
    }
  }
  return value
}

/** One row, whose own columns were already chosen with `droppedColumns`. */
export const cleanRow = (row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).map(([column, v]) => [column, withoutSecrets(v)]))
