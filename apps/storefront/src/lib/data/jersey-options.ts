"use server"

import { channelHeaders } from "@lib/channels"
import { sdk } from "@lib/config"
import { JerseyOptions } from "@lib/util/jersey-options"

/** Neither a size guide nor printing when it can't be read. */
export async function getJerseyOptions(
  channel: string,
  productId: string
): Promise<JerseyOptions> {
  return sdk.client
    .fetch<JerseyOptions>(`/store/jersey-options/${productId}`, {
      headers: channelHeaders(channel),
      next: { revalidate: 60 },
      cache: "force-cache",
    })
    .catch(() => ({ print: null, size_guide: null }))
}
