import { ContainerRegistrationKeys, generateEntityId } from "@medusajs/framework/utils"
import { cleanRow } from "../../saleor-archive/clean"
import type { StepContext } from "../context"
import type { ArchiveTable } from "../source"
import { chunk } from "../transform"
import type { Check } from "../types"

const BATCH = 1000
/** The archive shares the server's disk with the store's own database. */
const MAX_BYTES = 500 * 1024 * 1024

/**
 * Copies every Saleor table row by row, for what Medusa has no place for:
 * order events, all payment attempts, attributes, vouchers and so on.
 */
export async function importArchive(ctx: StepContext): Promise<void> {
  const { container, report, source } = ctx
  const pg: any = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const tables = await source.archiveTables()
  report.total(tables.reduce((sum, t) => sum + t.rows, 0))

  // Written only where something changed, so a second run changes nothing.
  const save = async (table: string, rows: { id: string; data: Record<string, unknown> }[]) => {
    for (const part of chunk(rows, 250)) {
      const written = await pg.raw(
        `INSERT INTO saleor_archive_record AS r (id, "table", row_id, data)
         VALUES ${part.map(() => "(?, ?, ?, ?::jsonb)").join(", ")}
         ON CONFLICT ("table", row_id) WHERE deleted_at IS NULL
         DO UPDATE SET data = excluded.data, updated_at = now()
         WHERE r.data IS DISTINCT FROM excluded.data
         RETURNING (xmax = 0) AS created`,
        part.flatMap((row) => [
          generateEntityId(undefined, "sarc"),
          table,
          row.id,
          JSON.stringify(row.data),
        ])
      )
      const created = written.rows.filter((r: { created: boolean }) => r.created).length
      report.add("created", created)
      report.add("updated", written.rows.length - created)
      report.add("unchanged", part.length - written.rows.length)
    }
  }

  let bytes = 0
  const copied: ArchiveTable[] = []
  // Smallest first, so a huge log can't push out the rest.
  for (const table of [...tables].sort((a, b) => a.bytes - b.bytes)) {
    if (bytes + table.bytes > MAX_BYTES) {
      report.warn(
        `Left out: it takes ${Math.round(table.bytes / 1024 / 1024)} MB, more than the archive has room for.`,
        table.name
      )
      continue
    }
    bytes += table.bytes
    report.note(table.name)
    try {
      for await (const rows of source.archiveRows(table, BATCH)) {
        report.checkpoint()
        await save(table.name, rows.map((r) => ({ id: r.id, data: cleanRow(r.data) })))
      }
      copied.push(table)
    } catch (error) {
      report.checkpoint()
      report.fail(error, table.name)
    }
  }
  report.note("")

  await addAttributes(ctx, pg)

  const archived: { table: string; rows: number }[] = await pg("saleor_archive_record")
    .whereNull("deleted_at")
    .groupBy("table")
    .select("table", pg.raw("count(*)::int AS rows"))
  const rowsOf = new Map(archived.map((a) => [a.table, a.rows]))
  const incomplete = copied.filter((t) => (rowsOf.get(t.name) ?? 0) < t.rows)
  incomplete.forEach((t) =>
    report.warn(`${rowsOf.get(t.name) ?? 0} of ${t.rows} rows are in the archive.`, t.name)
  )
  const checks: Check[] = [
    {
      label: "Saleor tables archived in full",
      expected: String(tables.length),
      actual: String(copied.length - incomplete.length),
      ok: copied.length - incomplete.length === tables.length,
    },
  ]
  report.checks(checks)
}

/**
 * Attributes that customers saw in Saleor go on the product itself. Only the
 * metadata is touched, so edits made in Medusa stay.
 */
async function addAttributes({ source, store }: StepContext, pg: any): Promise<void> {
  const attributes = await source.productAttributes()
  const products = await store.load("product")
  const rows = [...attributes].flatMap(([saleorId, values]) => {
    const id = products.get(saleorId)?.medusa_id
    return id ? [[id, JSON.stringify({ saleor_attributes: values })]] : []
  })
  for (const part of chunk(rows, 250)) {
    await pg.raw(
      `UPDATE product p
       SET metadata = coalesce(p.metadata, '{}'::jsonb) || v.extra, updated_at = now()
       FROM (VALUES ${part.map(() => "(?, ?::jsonb)").join(", ")}) AS v (id, extra)
       WHERE p.id = v.id
         AND p.metadata->'saleor_attributes' IS DISTINCT FROM v.extra->'saleor_attributes'`,
      part.flat()
    )
  }
}
