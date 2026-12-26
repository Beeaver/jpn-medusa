"use server"

import { resolveChannel } from "@lib/channels"
import { sdk } from "@lib/config"
import { localizedPath } from "@lib/util/localized-path"
import { FetchError } from "@medusajs/js-sdk"
import { revalidateTag } from "next/cache"
import { prefillCheckout } from "./checkout"
import {
  getCacheTag,
  getSignInRequest,
  removeSignInRequest,
  setAuthToken,
  setSignInRequest,
} from "./cookies"
import { transferCart } from "./customer"

/**
 * Signing in with a code or a link sent by email. Like the bag actions, these
 * return the message for the customer, because Next.js hides thrown ones in
 * production.
 */
export type SendCodeResult = {
  error?: string
  /** Seconds before another email can be asked for. */
  resendIn?: number
}

export type SignInResult = {
  error?: string
  /** Page to open now that the customer is signed in. */
  path?: string
}

const OFFLINE = "We couldn't reach the store. Please try again in a moment."

/** The backend words its refusals for customers; other failures are ours. */
const toError = (error: unknown, fallback = OFFLINE) => {
  const { status, message } = error as FetchError
  if (status && status < 500 && message) {
    return { error: message }
  }
  console.error(error)
  return { error: fallback }
}

/** False until the shop's email is set up; passwords are used until then. */
export async function isEmailSignInAvailable(): Promise<boolean> {
  return sdk.client
    .fetch<{ available: boolean }>("/store/sign-in-code", {
      next: { revalidate: 60 },
    })
    .then(({ available }) => available)
    .catch(() => false)
}

export async function sendSignInCode(input: {
  email: string
  channel: string
  next?: string
}): Promise<SendCodeResult> {
  try {
    const { request_id, resend_in, expires_in } = await sdk.client.fetch<{
      request_id: string
      resend_in: number
      expires_in: number
    }>("/store/sign-in-code", {
      method: "POST",
      body: {
        email: input.email.trim(),
        channel: resolveChannel(input.channel).slug,
        next: input.next,
      },
    })

    await setSignInRequest(request_id, expires_in)
    return { resendIn: resend_in }
  } catch (error) {
    return toError(
      error,
      "We couldn't send the email. Please try again in a moment, or use a password."
    )
  }
}

export async function signInWithCode(
  code: string,
  channel: string
): Promise<SignInResult> {
  const requestId = await getSignInRequest()

  if (!requestId) {
    return { error: "That code has expired. Please ask for a new one." }
  }
  return signIn({ request_id: requestId, code }, channel)
}

export async function signInWithLink(
  token: string,
  channel: string
): Promise<SignInResult> {
  return signIn({ token }, channel)
}

async function signIn(
  proof: { request_id: string; code: string } | { token: string },
  channel: string
): Promise<SignInResult> {
  let next: string

  try {
    const result = await sdk.client.fetch<{ token: string; next: string }>(
      "/store/sign-in-code/verify",
      { method: "POST", body: proof }
    )
    next = result.next
    await setAuthToken(result.token, 30)
    await removeSignInRequest()
  } catch (error) {
    return toError(error)
  }

  revalidateTag(await getCacheTag("customers"))
  // The customer is signed in even if their old bag can't come along.
  await transferCart().catch(console.error)
  if (next === "/checkout") {
    await prefillCheckout()
  }
  return { path: localizedPath(channel, next) }
}
