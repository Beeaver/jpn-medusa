import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { channelMarker } from "../channels/sync"
import { CHANNELS } from "../channels/config"
import { touch } from "./connection"
import { SaleorSource } from "./source"
import { MigrationStore } from "./store"
import { ChannelTarget } from "./transform"
import {
  Check,
  Issue,
  MigrationError,
  MigrationSettings,
  SaleorChannel,
  StepState,
  StoppedError,
} from "./types"

const MAX_ISSUES = 200

export const emptyStep = (status: StepState["status"] = "idle"): StepState => ({
  status,
  total: 0,
  created: 0,
  updated: 0,
  unchanged: 0,
  failed: 0,
  issues: [],
  moreIssues: 0,
})

/** Error text that is safe to show and store. SQL errors can hold customer data. */
export function describeError(error: unknown): string {
  const e = error as any
  if (e instanceof MigrationError) {
    return e.message
  }
  if (e?.code === "23505") {
    return `Something with the same value already exists in Medusa (${e.constraint ?? "unique value"}).`
  }
  const message = String(e?.message ?? "").split("\n")[0]
  if (MedusaError.isMedusaError(e) && !/^(insert|update|select|delete) /i.test(message)) {
    return message.slice(0, 300)
  }
  return `Unexpected error (${e?.code ?? e?.name ?? "unknown"}).`
}

export class StepReport {
  constructor(
    readonly state: StepState,
    private stopRequested: () => boolean
  ) {}

  /** Call between items: it ends the step when a stop was asked for. */
  checkpoint(): void {
    touch()
    if (this.stopRequested()) {
      throw new StoppedError()
    }
  }

  total(total: number): void {
    this.state.total = total
  }

  add(key: "created" | "updated" | "unchanged" | "failed", by = 1): void {
    this.state[key] += by
  }

  note(note: string): void {
    this.state.note = note
  }

  warn(message: string, ref?: string): void {
    this.issue({ level: "warning", message, ref })
  }

  /** One item failed; the step goes on with the rest. */
  fail(error: unknown, ref?: string): void {
    this.state.failed++
    this.issue({ level: "error", message: describeError(error), ref })
  }

  checks(checks: Check[]): void {
    this.state.checks = checks
  }

  private issue(issue: Issue): void {
    if (this.state.issues.length < MAX_ISSUES) {
      this.state.issues.push(issue)
    } else {
      this.state.moreIssues++
    }
  }
}

export type StepContext = {
  container: MedusaContainer
  source: SaleorSource
  store: MigrationStore
  settings: MigrationSettings
  report: StepReport
}

export type MedusaTarget = ChannelTarget & { salesChannelId: string }

/** The selected Saleor channels, default channel first. */
export async function selectedChannels(ctx: StepContext): Promise<SaleorChannel[]> {
  const defaultSlug = CHANNELS.find((c) => c.isDefault)?.handle
  const channels = (await ctx.source.channels()).filter((c) =>
    ctx.settings.channels.includes(c.slug)
  )
  if (!channels.length) {
    throw new MigrationError("Choose at least one channel to import.")
  }
  return channels.sort(
    (a, b) => Number(b.slug === defaultSlug) - Number(a.slug === defaultSlug)
  )
}

/** The Medusa sales channel of a Saleor channel, if it exists. */
export async function findSalesChannels(
  container: MedusaContainer
): Promise<(slug: string) => { id: string; name: string } | undefined> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "name", "description"],
  })
  return (slug) => {
    const configured = CHANNELS.find((c) => c.handle === slug)?.name
    return (
      data.find((c) => c.description?.includes(channelMarker(slug))) ??
      (configured ? data.find((c) => c.name === configured) : undefined)
    )
  }
}

/** Sales channel and region of each selected channel. Needs the channels step. */
export async function resolveTargets(ctx: StepContext): Promise<MedusaTarget[]> {
  const query = ctx.container.resolve(ContainerRegistrationKeys.QUERY)
  const [channels, salesChannel, { data: regions }] = await Promise.all([
    selectedChannels(ctx),
    findSalesChannels(ctx.container),
    query.graph({
      entity: "region",
      fields: ["id", "currency_code", "countries.iso_2"],
    }),
  ])
  return channels.map((channel) => {
    const target = salesChannel(channel.slug)
    const region = regions.find(
      (r) =>
        r.currency_code === channel.currency &&
        r.countries?.some((c) => c?.iso_2 === channel.country)
    )
    if (!target || !region) {
      throw new MigrationError(
        `Channel "${channel.slug}" isn't set up in Medusa yet. Run the Channels step first.`
      )
    }
    return {
      slug: channel.slug,
      currency: channel.currency,
      regionId: region.id,
      salesChannelId: target.id,
    }
  })
}
