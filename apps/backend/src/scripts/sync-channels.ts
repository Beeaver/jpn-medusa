import { ExecArgs } from "@medusajs/framework/types"
import { syncStoreTopology } from "../lib/channels/sync"

/**
 * Adds channels, regions and stock locations that were added to
 * src/lib/channels/config.ts after the first deploy.
 *
 *   npx medusa exec ./src/scripts/sync-channels.js   (in the backend container)
 *   npx medusa exec ./src/scripts/sync-channels.ts   (in development)
 */
export default async function syncChannels({ container }: ExecArgs) {
  await syncStoreTopology(container)
}
