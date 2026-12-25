import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { requireDatabase } from "./connection"
import { describeError, emptyStep, StepContext, StepReport } from "./context"
import { buildOverview } from "./overview"
import { SaleorSource } from "./source"
import { importArchive } from "./steps/archive"
import { importCategories, importCollections } from "./steps/catalog"
import { importChannels } from "./steps/channels"
import { importCustomers } from "./steps/customers"
import { copyImages } from "./steps/images"
import { importOrders } from "./steps/orders"
import { importProducts } from "./steps/products"
import { importStock } from "./steps/stock"
import { verify } from "./steps/verify"
import { MigrationStore } from "./store"
import { MigrationError, StepName, STEPS, StepState, StoppedError } from "./types"

const RUNNERS: Record<StepName, (ctx: StepContext) => Promise<void>> = {
  channels: importChannels,
  categories: importCategories,
  collections: importCollections,
  products: importProducts,
  stock: importStock,
  images: copyImages,
  customers: importCustomers,
  orders: importOrders,
  archive: importArchive,
  verify,
}

type Steps = Partial<Record<StepName, StepState>>

/** The run in progress, in the server process that started it. */
let run: { steps: Steps; stop: boolean } | undefined

export const isRunning = () => !!run

export function stopRun(): void {
  if (run) {
    run.stop = true
  }
}

export async function stepStates(container: MedusaContainer): Promise<Steps> {
  if (run) {
    return run.steps
  }
  const steps = (await new MigrationStore(container).read("steps")) ?? {}
  // Saved as running but nothing runs: the server restarted meanwhile.
  for (const step of Object.values(steps)) {
    if (step.status === "running" || step.status === "queued") {
      step.error =
        step.status === "running"
          ? "The server restarted during this step. Run it again; finished items are skipped."
          : undefined
      step.status = step.status === "running" ? "failed" : "stopped"
    }
  }
  return steps
}

/** Starts the steps in order and returns; progress is read with stepStates. */
export async function startRun(
  container: MedusaContainer,
  requested: StepName[]
): Promise<void> {
  if (run) {
    throw new MigrationError("A run is already in progress.")
  }
  const db = requireDatabase()
  const steps = STEPS.filter((s) => requested.includes(s))
  // Claimed before anything is awaited, so two clicks can't start two runs.
  const current = (run = { steps: {} as Steps, stop: false })

  const store = new MigrationStore(container)
  try {
    const [settings, previous] = await Promise.all([
      store.read("settings"),
      store.read("steps"),
    ])
    if (!settings) {
      throw new MigrationError("Check Saleor and save the settings first.")
    }
    current.steps = {
      ...previous,
      ...Object.fromEntries(steps.map((s) => [s, emptyStep("queued")])),
    }
    await store.write("steps", current.steps)
    void execute(container, current, steps, {
      container,
      source: new SaleorSource(db),
      store,
      settings,
    }).finally(() => {
      run = undefined
    })
  } catch (error) {
    run = undefined
    throw error
  }
}

async function execute(
  container: MedusaContainer,
  current: { steps: Steps; stop: boolean },
  steps: StepName[],
  base: Omit<StepContext, "report">
): Promise<void> {
  const logger: Logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const persist = () =>
    base.store
      .write("steps", current.steps)
      .catch((error) => logger.warn(`Saleor migration: progress not saved (${describeError(error)})`))
  const timer = setInterval(persist, 5_000)

  let halted = false
  for (const name of steps) {
    const state = current.steps[name]!
    if (halted || current.stop) {
      state.status = "stopped"
      continue
    }
    state.status = "running"
    state.startedAt = new Date().toISOString()
    await persist()
    const report = new StepReport(state, () => current.stop)
    try {
      await RUNNERS[name]({ ...base, report })
      state.status = "done"
    } catch (error) {
      halted = true
      if (error instanceof StoppedError) {
        state.status = "stopped"
      } else {
        state.status = "failed"
        state.error = describeError(error)
      }
    }
    state.finishedAt = new Date().toISOString()
    logger.info(
      `Saleor migration: ${name} ${state.status}, ${state.created} created, ${state.updated} updated, ${state.unchanged} unchanged, ${state.failed} failed`
    )
  }
  clearInterval(timer)
  await persist()
  // So the page's "already migrated" numbers are current.
  await buildOverview(base.source, base.store, base.settings)
    .then((overview) => base.store.write("overview", overview))
    .catch((error) => logger.warn(`Saleor migration: overview not updated (${describeError(error)})`))
}
