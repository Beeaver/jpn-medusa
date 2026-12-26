"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import { answerShop, listOrderTeams } from "@lib/data/team"
import {
  MAX_TEXT,
  TeamAnswer,
  TeamConversation as Conversation,
  TeamEntry,
} from "@lib/util/team"
import ErrorMessage from "@modules/checkout/components/error-message"
import {
  Button,
  LoadingSpinner,
  ValidatedField,
  ValidatedForm,
} from "@xsite/common/client"
import Image from "next/image"
import { useCallback, useEffect, useRef, useState } from "react"

const REFRESH_MS = 30_000

const time = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kathmandu",
})

const TITLES: Record<TeamEntry["kind"], (entry: TeamEntry) => string | null> = {
  message: () => null,
  design: (entry) => `Design, version ${entry.version}`,
  changes: (entry) => `Changes asked for version ${entry.version}`,
  approval: (entry) => `Version ${entry.version} approved`,
  reopened: (entry) => `Version ${entry.version} opened again for changes`,
}

const Entry = ({ entry }: { entry: TeamEntry }) => {
  const title = TITLES[entry.kind](entry)
  const isMine = entry.author === "customer"
  return (
    <li
      className={`max-w-[85%] border border-border px-4 py-3 ${
        isMine ? "self-end bg-muted" : "self-start"
      }`}
    >
      <p className="text-xs text-muted-foreground">
        {`${isMine ? "You" : "Jersey Pasal Nepal"}, ${time.format(
          new Date(entry.created_at)
        )}`}
      </p>
      {title && <p className="mt-1 text-sm font-semibold">{title}</p>}
      {entry.text && (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">
          {entry.text}
        </p>
      )}
      {entry.images.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {entry.images.map((url, index) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer">
                <Image
                  src={url}
                  alt={`Design version ${entry.version}, picture ${
                    index + 1
                  }. Opens in full size.`}
                  width={320}
                  height={320}
                  className="size-32 border border-border bg-background object-contain sm:size-40"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/** Designs from the shop, which the customer approves or sends back. */
export default function TeamConversation({
  id,
  orderId,
  conversation: loaded,
}: {
  id: string
  orderId: string
  conversation: Conversation
}) {
  const [conversation, setConversation] = useState(loaded)
  const [mode, setMode] = useState<"message" | "changes" | "approval">(
    "message"
  )
  const [text, setText] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const field = useRef<HTMLTextAreaElement>(null)
  const isPending = useRef(false)
  const answers = useRef(0)

  // Not router.refresh(): without a connection that reloads the whole page, and
  // what was typed is lost.
  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible" || isPending.current) return
    const before = answers.current
    const teams = await listOrderTeams(orderId).catch(() => undefined)
    const team = teams?.find((team) => team.id === id)
    // An answer sent meanwhile knows more than this.
    if (team && before === answers.current) {
      setConversation(team.conversation)
    }
  }, [id, orderId])

  useEffect(() => {
    if (conversation.closed) return
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [conversation.closed, refresh])

  const { entries, latest_version, approved_version, closed } = conversation
  // An answer is about the version that was on the page when it was started, so
  // a newer one starts over. What was typed stays.
  useEffect(() => setMode("message"), [latest_version])

  // Sent back already, so the next step is the shop's.
  const wasSentBack = entries.some(
    ({ kind, version }) => kind === "changes" && version === latest_version
  )

  const fieldLabel =
    mode === "changes"
      ? `What to change in version ${latest_version}`
      : "Message"

  const send = async (answer: TeamAnswer) => {
    if (isPending.current) return
    isPending.current = true
    answers.current += 1
    setPending(true)
    setError(undefined)
    const result = await answerShop(id, answer).catch(() => ({
      error: OFFLINE_ERROR,
      conversation: undefined,
    }))
    isPending.current = false
    setPending(false)
    if (!result.conversation) {
      setError(result.error)
      // There may be a newer design, or the shop may have closed this.
      refresh()
      return
    }
    setConversation(result.conversation)
    setMode("message")
    if (answer.kind !== "approval") setText("")
  }

  const open = (next: typeof mode) => {
    setError(undefined)
    setMode(next)
    if (next === "changes") {
      requestAnimationFrame(() => field.current?.focus())
    }
  }

  return (
    <section
      aria-label="Design and messages"
      className="mt-2 border-t border-border pt-4"
    >
      <h3 className="font-semibold">Design and messages</h3>
      {approved_version !== null ? (
        <p role="status" className="mt-1 text-sm text-muted-foreground">
          {`You approved version ${approved_version}, so the design is locked. ${
            conversation.list_locked
              ? "The names, numbers and sizes are locked too."
              : "Names, numbers and sizes can still be filled in."
          }`}
        </p>
      ) : (
        !entries.length &&
        !closed && (
          <p className="mt-1 text-sm text-muted-foreground">
            We&apos;ll show your jersey design here for you to approve. Tell us
            about colours, logos or anything else you have in mind.
          </p>
        )
      )}

      {entries.length > 0 && (
        <ol className="mt-4 flex flex-col gap-3">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ol>
      )}

      {!closed && latest_version !== null && mode !== "changes" && (
        <div className="mt-4 border border-border bg-muted p-4">
          {mode === "approval" ? (
            <>
              <p className="font-semibold">{`Approve version ${latest_version}?`}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                We print it as shown. The design and the messages are locked
                after this, and so are the names, numbers and sizes once they
                are all filled in.
              </p>
            </>
          ) : (
            <p className="font-semibold">
              {wasSentBack
                ? `You asked for changes to version ${latest_version}. We'll send a new one.`
                : `Is version ${latest_version} right?`}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            {mode === "approval" ? (
              <>
                <Button
                  type="button"
                  className="h-11 rounded-none"
                  disabled={pending}
                  onClick={() =>
                    send({ kind: "approval", version: latest_version })
                  }
                >
                  {pending ? (
                    <span>
                      <LoadingSpinner />
                      Approving…
                    </span>
                  ) : (
                    "Yes, approve and lock"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-none"
                  disabled={pending}
                  onClick={() => open("message")}
                >
                  Go back
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant={wasSentBack ? "outline" : "default"}
                  className="h-11 rounded-none"
                  onClick={() => open("approval")}
                >
                  {wasSentBack ? "Approve it after all" : "Approve design"}
                </Button>
                {!wasSentBack && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-none"
                    onClick={() => open("changes")}
                  >
                    Ask for changes
                  </Button>
                )}
              </>
            )}
          </div>
          {mode === "approval" && <ErrorMessage error={error} />}
        </div>
      )}

      {!closed && mode !== "approval" && (
        <ValidatedForm
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const said = text.trim()
            if (mode === "changes" && latest_version !== null) {
              send({ kind: "changes", version: latest_version, text: said })
            } else {
              send({ kind: "message", text: said })
            }
          }}
        >
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{fieldLabel}</span>
            <ValidatedField label={fieldLabel}>
              <textarea
                ref={field}
                required
                rows={3}
                maxLength={MAX_TEXT}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="w-full border border-input bg-background p-3 text-base outline-none focus-visible:border-foreground sm:text-sm"
              />
            </ValidatedField>
          </label>
          <ErrorMessage error={error} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="submit"
              variant={mode === "changes" ? "default" : "outline"}
              className="h-11 rounded-none"
              disabled={pending}
            >
              {pending ? (
                <span>
                  <LoadingSpinner />
                  Sending…
                </span>
              ) : mode === "changes" ? (
                "Send back for changes"
              ) : (
                "Send message"
              )}
            </Button>
            {mode === "changes" && (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-none"
                disabled={pending}
                onClick={() => open("message")}
              >
                Go back
              </Button>
            )}
          </div>
        </ValidatedForm>
      )}
    </section>
  )
}
