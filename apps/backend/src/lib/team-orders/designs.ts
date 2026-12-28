import { randomUUID } from "crypto"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { uploadFilesWorkflow } from "@medusajs/medusa/core-flows"
import {
  canSendEmail,
  emailButton,
  emailPage,
  escapeHtml,
  SHOP,
} from "../email/layout"
import { getPlaced, locked, PlacedOrder, save } from "./orders"
import { EntryKind, invalid, isListLocked } from "./rules"
import { TeamOrderRecord, teamOrders } from "./store"
import { imageFormat } from "./upload"

/**
 * The conversation between the shop and the customer about a team's design. The
 * shop sends pictures as versions; the customer approves the latest or sends it
 * back. An approval makes everything read-only, until the shop reopens it.
 */

export type TeamEntry = {
  id: string
  author: "shop" | "customer"
  kind: EntryKind
  text: string | null
  images: string[]
  version: number | null
  created_at: string
  /** Left out for the customer. */
  staff_name?: string | null
}

export type TeamConversation = {
  entries: TeamEntry[]
  /** The version to look at, if there is one. */
  latest_version: number | null
  approved_version: number | null
  /** Nothing can be added. */
  closed: boolean
  /** The players can't change either. */
  list_locked: boolean
}

const MAX_ENTRIES = 500
/** Messages this soon after the last one don't get an email of their own. */
const QUIET_MINUTES = 15

const isClosed = (teamOrder: TeamOrderRecord, order: PlacedOrder) =>
  order.canceled || teamOrder.approved_version !== null

function assertOpen(teamOrder: TeamOrderRecord, order: PlacedOrder) {
  if (order.canceled) {
    throw invalid("This order was cancelled")
  }
  if (isClosed(teamOrder, order)) {
    throw invalid("The design is approved, so nothing can be added")
  }
}

const latestVersion = (entries: { kind: string; version: number | null }[]) =>
  entries.reduce<number | null>(
    (latest, { kind, version }) =>
      kind === "design" ? Math.max(latest ?? 0, version ?? 0) : latest,
    null
  )

const listEntries = (container: MedusaContainer, id: string) =>
  teamOrders(container).listTeamOrderEntries(
    { team_order_id: id },
    { order: { created_at: "ASC", id: "ASC" }, take: MAX_ENTRIES + 1 }
  )

export async function getConversation(
  container: MedusaContainer,
  id: string,
  { withStaff = false } = {}
): Promise<TeamConversation> {
  const [{ teamOrder, order }, entries] = await Promise.all([
    getPlaced(container, { id }),
    listEntries(container, id),
  ])
  return {
    entries: entries.map((entry) => ({
      id: entry.id,
      author: entry.author,
      kind: entry.kind,
      text: entry.text,
      images: (entry.images as unknown as string[] | null) ?? [],
      version: entry.version,
      created_at: new Date(entry.created_at).toISOString(),
      ...(withStaff && { staff_name: entry.staff_name }),
    })),
    latest_version: latestVersion(entries),
    approved_version: teamOrder.approved_version,
    closed: isClosed(teamOrder, order),
    list_locked: isListLocked(teamOrder),
  }
}

/** Reads the conversation as it is now, for one change at a time. */
const whileOpen = <T>(
  container: MedusaContainer,
  id: string,
  work: (
    teamOrder: TeamOrderRecord,
    order: PlacedOrder,
    entries: Awaited<ReturnType<typeof listEntries>>
  ) => Promise<T>
) =>
  locked(container, id, async () => {
    const { teamOrder, order } = await getPlaced(container, { id })
    assertOpen(teamOrder, order)
    const entries = await listEntries(container, id)
    if (entries.length >= MAX_ENTRIES) {
      throw invalid("This conversation is full. Please call or email instead.")
    }
    return work(teamOrder, order, entries)
  })

// The shop

export type Staff = { name: string | null }

export async function getStaff(
  container: MedusaContainer,
  userId: string
): Promise<Staff> {
  const [user] = await container
    .resolve(Modules.USER)
    .listUsers({ id: userId }, { take: 1 })
  return {
    name:
      [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
      user?.email ||
      null,
  }
}

/** The answer says whether the customer got an email about it. */
export async function sendShopMessage(
  container: MedusaContainer,
  id: string,
  staff: Staff,
  text: string
): Promise<{ emailed: boolean }> {
  const { teamOrder, order, isQuiet } = await whileOpen(
    container,
    id,
    async (teamOrder, order, entries) => {
      const last = entries.at(-1)
      await teamOrders(container).createTeamOrderEntries({
        team_order_id: id,
        author: "shop",
        staff_name: staff.name,
        kind: "message",
        text,
      })
      return {
        teamOrder,
        order,
        isQuiet:
          last?.author === "shop" &&
          Date.now() - new Date(last.created_at).getTime() <
            QUIET_MINUTES * 60_000,
      }
    }
  )
  // They were emailed a moment ago, and will see this message too.
  return {
    emailed: isQuiet
      ? canSendEmail()
      : await emailCustomer(container, teamOrder, order, "message"),
  }
}

export async function sendDesign(
  container: MedusaContainer,
  id: string,
  staff: Staff,
  { text, files }: { text: string | null; files: { buffer: Buffer }[] }
): Promise<{ emailed: boolean }> {
  if (!files.length) {
    throw invalid("Choose at least one picture of the design")
  }
  const pictures = files.map(({ buffer }) => {
    const format = imageFormat(buffer)
    if (!format) {
      throw invalid("Designs have to be PNG, JPG or WebP pictures")
    }
    return {
      // Can't be guessed: whoever has the address can open the picture.
      filename: `team-design-${randomUUID()}.${format.ext}`,
      mimeType: format.mimeType,
      content: buffer.toString("binary"),
      access: "public" as const,
    }
  })

  // Checked before uploading too, which is too slow to do inside the lock.
  const current = await getPlaced(container, { id })
  assertOpen(current.teamOrder, current.order)
  const { result: uploaded } = await uploadFilesWorkflow(container).run({
    input: { files: pictures },
  })

  const placed = await whileOpen(
    container,
    id,
    async (teamOrder, order, entries) => {
      await teamOrders(container).createTeamOrderEntries({
        team_order_id: id,
        author: "shop",
        staff_name: staff.name,
        kind: "design",
        text,
        images: uploaded.map((file) => file.url) as unknown as Record<
          string,
          unknown
        >,
        version: (latestVersion(entries) ?? 0) + 1,
      })
      return { teamOrder, order }
    }
  )
  return {
    emailed: await emailCustomer(
      container,
      placed.teamOrder,
      placed.order,
      "design"
    ),
  }
}

/** For a mistake found after the approval. The customer has to approve again. */
export const reopenDesign = (
  container: MedusaContainer,
  id: string,
  staff: Staff
) =>
  locked(container, id, async () => {
    const { teamOrder, order } = await getPlaced(container, { id })
    if (order.canceled || teamOrder.approved_version === null) {
      throw invalid("There is no approved design to reopen")
    }
    if (teamOrder.status === "done") {
      throw invalid("These jerseys are done, so the design can't change any more")
    }
    await teamOrders(container).createTeamOrderEntries({
      team_order_id: id,
      author: "shop",
      staff_name: staff.name,
      kind: "reopened",
      version: teamOrder.approved_version,
    })
    await save(container, id, { approved_version: null })
  })

const EMAILS = {
  design: {
    subject: (team: string) => `Your jersey design for ${team} is ready to check`,
    text: "Have a look at the design. You can approve it, or tell us what to change.",
    button: "See the design",
  },
  message: {
    subject: (team: string) => `New message about your ${team} jerseys`,
    text: "We wrote to you about your team's jerseys.",
    button: "Read the message",
  },
}

/** A failed email never undoes what was sent in the conversation. */
async function emailCustomer(
  container: MedusaContainer,
  { id, team_name }: TeamOrderRecord,
  order: PlacedOrder,
  kind: keyof typeof EMAILS
): Promise<boolean> {
  if (!order.email || !canSendEmail()) {
    return false
  }
  const { subject, text, button } = EMAILS[kind]
  const link = new URL(
    `/account/orders/details/${order.id}?team=${id}`,
    process.env.STOREFRONT_URL || "http://localhost:8000"
  ).toString()
  const note = `Sign in with ${order.email} to open order ${order.display_id}.`
  try {
    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: order.email,
      channel: "email",
      template: `team-order-${kind}`,
      content: {
        subject: `${subject(team_name)} | ${SHOP}`,
        text: [text, link, note].join("\n\n"),
        html: emailPage(`
        <p style="margin:0 0 8px;font-size:18px;font-weight:bold">${escapeHtml(team_name)}</p>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.5">${text}</p>
        <p style="margin:0 0 24px">${emailButton(escapeHtml(link), button)}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b">${escapeHtml(note)}</p>`),
      },
    })
    return true
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Could not email about a team order: ${(error as Error).message}`)
    return false
  }
}

// The customer. Callers check first that the order is theirs.

export type CustomerAnswer =
  | { kind: "message"; text: string }
  | { kind: "changes"; text: string; version: number }
  | { kind: "approval"; version: number }

export const answerShop = (
  container: MedusaContainer,
  id: string,
  answer: CustomerAnswer
) =>
  whileOpen(container, id, async (_teamOrder, _order, entries) => {
    if (
      answer.kind !== "message" &&
      answer.version !== latestVersion(entries)
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "There is a newer design. Reload the page to see it, then answer again."
      )
    }
    await teamOrders(container).createTeamOrderEntries({
      team_order_id: id,
      author: "customer",
      kind: answer.kind,
      text: "text" in answer ? answer.text : null,
      version: "version" in answer ? answer.version : null,
    })
    if (answer.kind === "approval") {
      await save(container, id, { approved_version: answer.version })
    }
  })
