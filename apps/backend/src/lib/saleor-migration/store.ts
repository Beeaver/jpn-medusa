import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { SALEOR_MIGRATION_MODULE } from "../../modules/saleor-migration"
import type SaleorMigrationModuleService from "../../modules/saleor-migration/service"
import { chunk } from "./transform"
import { EntryKind, MigrationSettings, Overview, StepName, StepState } from "./types"

export type Entry = {
  id: string
  saleor_id: string
  medusa_id: string
  hash: string | null
  data: Record<string, any> | null
}

/** The Medusa table each kind lives in. Images have no table of their own. */
const TABLES: Partial<Record<EntryKind, string>> = {
  category: "product_category",
  collection: "product_collection",
  product: "product",
  variant: "product_variant",
  customer: "customer",
  order: "order",
}

type StateValues = {
  settings: MigrationSettings
  overview: Overview
  steps: Partial<Record<StepName, StepState>>
}

/** What has been migrated, plus the page's settings and results. */
export class MigrationStore {
  private service: SaleorMigrationModuleService
  private pg: any
  private entries = new Map<EntryKind, Map<string, Entry>>()

  constructor(container: MedusaContainer) {
    this.service = container.resolve(SALEOR_MIGRATION_MODULE)
    this.pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  }

  /**
   * Migrated items of a kind by Saleor id. Items deleted in Medusa since are
   * left out, so the next run brings them back.
   */
  async load(kind: EntryKind): Promise<Map<string, Entry>> {
    const cached = this.entries.get(kind)
    if (cached) {
      return cached
    }
    const rows = (await this.service.listSaleorMigrationEntries(
      { kind },
      { take: null as any }
    )) as unknown as Entry[]

    const table = TABLES[kind]
    const alive = table
      ? await this.existing(table, rows.map((r) => r.medusa_id))
      : undefined
    const gone = alive ? rows.filter((r) => !alive.has(r.medusa_id)) : []
    for (const batch of chunk(gone, 500)) {
      await this.service.deleteSaleorMigrationEntries(batch.map((r) => r.id))
    }

    const map = new Map(
      rows
        .filter((r) => !alive || alive.has(r.medusa_id))
        .map((r) => [r.saleor_id, r])
    )
    this.entries.set(kind, map)
    return map
  }

  async save(
    kind: EntryKind,
    items: {
      saleor_id: string
      medusa_id: string
      hash?: string | null
      data?: Record<string, any> | null
    }[]
  ): Promise<void> {
    if (!items.length) {
      return
    }
    const known = await this.load(kind)
    const create = items.filter((i) => !known.has(i.saleor_id))
    const update = items.filter((i) => known.has(i.saleor_id))
    if (create.length) {
      const created = (await this.service.createSaleorMigrationEntries(
        create.map((i) => ({ ...i, kind }))
      )) as unknown as Entry[]
      created.forEach((entry) => known.set(entry.saleor_id, entry))
    }
    if (update.length) {
      const updated = (await this.service.updateSaleorMigrationEntries(
        update.map((i) => ({ ...i, id: known.get(i.saleor_id)!.id }))
      )) as unknown as Entry[]
      updated.forEach((entry) => known.set(entry.saleor_id, entry))
    }
  }

  async remove(kind: EntryKind, saleorIds: string[]): Promise<void> {
    const known = await this.load(kind)
    const ids = saleorIds.flatMap((id) => known.get(id)?.id ?? [])
    if (ids.length) {
      await this.service.deleteSaleorMigrationEntries(ids)
    }
    saleorIds.forEach((id) => known.delete(id))
  }

  async read<K extends keyof StateValues>(key: K): Promise<StateValues[K] | undefined> {
    const [row] = await this.service.listSaleorMigrationStates({ id: key })
    return row?.value as unknown as StateValues[K] | undefined
  }

  async write<K extends keyof StateValues>(key: K, value: StateValues[K]): Promise<void> {
    const data = { id: key, value: value as unknown as Record<string, unknown> }
    const [row] = await this.service.listSaleorMigrationStates({ id: key })
    row
      ? await this.service.updateSaleorMigrationStates(data)
      : await this.service.createSaleorMigrationStates(data)
  }

  private async existing(table: string, ids: string[]): Promise<Set<string>> {
    const found = new Set<string>()
    for (const batch of chunk(ids, 5000)) {
      const rows: string[] = await this.pg(table)
        .whereIn("id", batch)
        .whereNull("deleted_at")
        .pluck("id")
      rows.forEach((id) => found.add(id))
    }
    return found
  }
}
