import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { connectionInfo } from "../../../lib/saleor-migration/connection"
import { describeError } from "../../../lib/saleor-migration/context"
import { isRunning, stepStates } from "../../../lib/saleor-migration/runner"
import { storageKey } from "../../../lib/saleor-migration/steps/products"
import { MigrationStore } from "../../../lib/saleor-migration/store"
import { MigrationError } from "../../../lib/saleor-migration/types"

/** Everything the page shows. Never holds the database password. */
export async function pageState(container: MedusaContainer) {
  const store = new MigrationStore(container)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [settings, overview, steps, { data: locations }] = await Promise.all([
    store.read("settings"),
    store.read("overview"),
    stepStates(container),
    query.graph({ entity: "stock_location", fields: ["id", "name"] }),
  ])
  return {
    connection: connectionInfo() ?? null,
    running: isRunning(),
    settings: settings ?? null,
    overview: overview ?? null,
    steps,
    locations,
    image_storage: storageKey() === "local" ? "local" : "s3",
  }
}

/** Answers with a message that is safe to show; details stay out of responses. */
export function handle(
  action: (req: MedusaRequest) => Promise<unknown>
): (req: MedusaRequest, res: MedusaResponse) => Promise<void> {
  return async (req, res) => {
    try {
      res.json(await action(req))
    } catch (error) {
      const known = error instanceof MigrationError
      res.status(known ? 400 : 500).json({ message: describeError(error) })
    }
  }
}

export function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body)
  if (!result.success) {
    // Field names only: a value here could be a password.
    const fields = [...new Set(result.error.issues.map((i) => i.path.join(".")))]
    throw new MigrationError(`Check these fields: ${fields.filter(Boolean).join(", ") || "request"}.`)
  }
  return result.data
}

export function requireIdle(): void {
  if (isRunning()) {
    throw new MigrationError("Wait for the run to finish, or stop it first.")
  }
}
