import { z } from "@medusajs/framework/zod"
import { startRun, stopRun } from "../../../../lib/saleor-migration/runner"
import { STEPS } from "../../../../lib/saleor-migration/types"
import { handle, pageState, parse } from "../helpers"

const Run = z.object({ steps: z.array(z.enum(STEPS)).min(1) })

export const POST = handle(async (req) => {
  await startRun(req.scope, parse(Run, req.body).steps)
  return await pageState(req.scope)
})

/** Asks the run to stop after the item it is on. */
export const DELETE = handle(async (req) => {
  stopRun()
  return await pageState(req.scope)
})
