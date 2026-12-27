"use server"

import { channelHeaders } from "@lib/channels"
import { sdk } from "@lib/config"
import {
  BagTeamOrder,
  CustomerTeamOrder,
  TeamAnswer,
  TeamConversation,
  TeamLink,
  TeamPlayer,
  TeamSetup,
} from "@lib/util/team"
import { revalidateTag } from "next/cache"
import { getOrSetCart } from "./cart"
import { getAuthHeaders, getCacheTag, getCartId } from "./cookies"

/** Like the bag's actions, these return the message for the customer. */
export type TeamResult = { error?: string }

const NO_SETUP: TeamSetup = {
  products: {},
  pricing: {
    min_quantity: null,
    printing_charge: null,
    discount_percent: null,
    discount_from: null,
  },
}

/** The backend words its refusals for customers, except those about stock. */
function toError(error: unknown, fallback: string): string {
  const { status, message = "" } = error as {
    status?: number
    message?: string
  }
  if (/inventory/i.test(message)) {
    return "There isn't enough stock for some of these sizes. Choose other sizes, or contact us."
  }
  if (status && status >= 400 && status < 500) {
    return message
  }
  console.error(error)
  return fallback
}

async function refreshCart() {
  for (const name of ["carts", "fulfillment"]) {
    const tag = await getCacheTag(name)
    if (tag) revalidateTag(tag)
  }
}

/** Which products can be ordered for a team. None when it can't be read. */
export async function getTeamSetup(channel: string): Promise<TeamSetup> {
  return sdk.client
    .fetch<TeamSetup>("/store/team-setup", {
      headers: channelHeaders(channel),
      next: { revalidate: 60 },
      cache: "force-cache",
    })
    .catch(() => NO_SETUP)
}

export async function getBagTeamOrder(
  id: string,
  channel: string
): Promise<BagTeamOrder | undefined> {
  const cartId = await getCartId()
  if (!cartId) return

  return sdk.client
    .fetch<{ team_order: BagTeamOrder }>(
      `/store/team-orders/${encodeURIComponent(id)}`,
      {
        query: { cart_id: cartId },
        headers: channelHeaders(channel),
        cache: "no-store",
      }
    )
    .then(({ team_order }) => team_order)
    .catch(() => undefined)
}

export async function saveTeamOrder(
  channel: string,
  order: {
    team_name: string
    jerseys: { product_id: string; quantity: number }[]
    players?: TeamPlayer[]
    replaces?: string
  }
): Promise<TeamResult> {
  try {
    const cart = await getOrSetCart(channel)
    await sdk.client.fetch("/store/team-orders", {
      method: "POST",
      body: { ...order, cart_id: cart.id },
      headers: { ...(await getAuthHeaders()), ...channelHeaders(channel) },
    })
    await refreshCart()
    return {}
  } catch (error) {
    return {
      error: toError(
        error,
        "We couldn't add your team order. Please try again."
      ),
    }
  }
}

/** Takes the whole team order out of the bag. */
export async function removeTeamOrder(id: string) {
  await sdk.client.fetch(`/store/team-orders/${encodeURIComponent(id)}`, {
    method: "DELETE",
    query: { cart_id: await getCartId() },
    headers: await getAuthHeaders(),
  })
  await refreshCart()
}

const linkPath = (token: string) =>
  `/store/team-links/${encodeURIComponent(token)}`

/** Undefined when the link has expired, was replaced or never existed. */
/** Only for the signed-in customer who placed the order. */
export async function listOrderTeams(
  orderId: string
): Promise<CustomerTeamOrder[] | undefined> {
  return sdk.client
    .fetch<{ team_orders: CustomerTeamOrder[] }>(
      "/store/customers/me/team-orders",
      {
        query: { order_id: orderId },
        headers: await getAuthHeaders(),
        cache: "no-store",
      }
    )
    .then(({ team_orders }) => team_orders)
    .catch((error) => {
      console.error(error)
      return undefined
    })
}

export async function answerShop(
  id: string,
  answer: TeamAnswer
): Promise<TeamResult & { conversation?: TeamConversation }> {
  try {
    return await sdk.client.fetch<{ conversation: TeamConversation }>(
      `/store/customers/me/team-orders/${encodeURIComponent(id)}/answers`,
      { method: "POST", body: answer, headers: await getAuthHeaders() }
    )
  } catch (error) {
    if ((error as { status?: number }).status === 401) {
      return { error: "You were signed out. Please sign in and try again." }
    }
    return {
      error: toError(error, "We couldn't send that. Please try again."),
    }
  }
}

export async function getTeamLink(
  token: string
): Promise<TeamLink | undefined> {
  return sdk.client
    .fetch<{ team: TeamLink }>(linkPath(token), { cache: "no-store" })
    .then(({ team }) => team)
    .catch((error) => {
      if (error?.status === 404) return undefined
      throw error
    })
}

export async function saveTeamLink(
  token: string,
  body: { revision: number; players: TeamPlayer[]; submit: boolean }
): Promise<TeamResult & { team?: TeamLink }> {
  try {
    return await sdk.client.fetch<{ team: TeamLink }>(linkPath(token), {
      method: "POST",
      body,
    })
  } catch (error) {
    return {
      error: toError(error, "We couldn't save your list. Please try again."),
    }
  }
}
