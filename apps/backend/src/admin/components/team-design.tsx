import {
  Button,
  Container,
  Heading,
  Label,
  StatusBadge,
  Text,
  Textarea,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import type { TeamConversation, TeamEntry } from "../../lib/team-orders/designs"
import { MAX_IMAGE_MB, MAX_IMAGES, MAX_TEXT } from "../../lib/team-orders/limits"
import { adminFetch } from "../lib/staff-access"

type Answer = { conversation: TeamConversation; emailed?: boolean }

const keyOf = (id: string) => ["team-orders", "conversation", id]

/** Looks for the customer's answers now and then while the page is open. */
export const useConversation = (id: string) =>
  useQuery({
    queryKey: keyOf(id),
    queryFn: async () =>
      (await adminFetch<Answer>(`team-orders/${id}/conversation`)).conversation,
    refetchInterval: 20_000,
  })

const time = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })

const TITLES: Record<TeamEntry["kind"], (entry: TeamEntry) => string | null> = {
  message: () => null,
  design: (entry) => `Design, version ${entry.version}`,
  changes: (entry) => `Asked for changes to version ${entry.version}`,
  approval: (entry) => `Approved version ${entry.version}`,
  reopened: (entry) => `Reopened version ${entry.version}`,
}

const Entry = ({ entry, customer }: { entry: TeamEntry; customer: string }) => {
  const title = TITLES[entry.kind](entry)
  const isShop = entry.author === "shop"
  return (
    <li
      className={`flex max-w-xl flex-col gap-1 rounded-lg border px-4 py-3 ${
        isShop ? "bg-ui-bg-subtle self-end" : "bg-ui-bg-base self-start"
      }`}
    >
      <Text size="xsmall" className="text-ui-fg-subtle">
        {`${isShop ? entry.staff_name ?? "Shop" : customer || "Customer"}, ${time(entry.created_at)}`}
      </Text>
      {title && (
        <Text size="small" weight="plus">
          {title}
        </Text>
      )}
      {entry.text && (
        <Text size="small" className="whitespace-pre-wrap break-words">
          {entry.text}
        </Text>
      )}
      {!!entry.images.length && (
        <div className="mt-1 flex flex-wrap gap-2">
          {entry.images.map((url, index) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              <img
                src={url}
                alt={`Version ${entry.version}, picture ${index + 1}`}
                className="bg-ui-bg-component size-32 rounded border object-contain"
              />
            </a>
          ))}
        </div>
      )}
    </li>
  )
}

/** Designs and messages, shared with the customer's order page. */
export const TeamDesign = ({
  id,
  customer,
  isDone,
}: {
  id: string
  customer: string
  isDone: boolean
}) => {
  const client = useQueryClient()
  const prompt = usePrompt()
  const { data: conversation, error } = useConversation(id)
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLOListElement>(null)

  const count = conversation?.entries.length ?? 0
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [count])

  const send = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      adminFetch<Answer>(`team-orders/${id}/${path}`, body),
    onSuccess: ({ conversation, emailed }, { path }) => {
      client.setQueryData(keyOf(id), conversation)
      client.invalidateQueries({ queryKey: ["team-orders", "list"] })
      if (path === "reopen") {
        toast.success("Reopened. The customer has to approve again.")
        return
      }
      setText("")
      setFiles([])
      if (emailed) {
        toast.success("Sent. The customer is told by email.")
      } else {
        toast.warning("Sent, but no email went out", {
          description: "Please tell the customer to look at their order.",
        })
      }
    },
    onError: (cause) => toast.error(cause.message),
  })

  if (!conversation) {
    return (
      <Container>
        <Text size="small" className="text-ui-fg-subtle">
          {error ? error.message : "Loading…"}
        </Text>
      </Container>
    )
  }

  const { entries, approved_version, latest_version, closed } = conversation

  const submit = () => {
    if (!files.length) {
      send.mutate({ path: "messages", body: { text } })
      return
    }
    const form = new FormData()
    files.forEach((file) => form.append("files", file))
    form.append("text", text)
    send.mutate({ path: "designs", body: form })
  }
  const pick = (picked: File[]) => {
    if (picked.some((file) => file.size > MAX_IMAGE_MB * 1024 * 1024)) {
      toast.error(`Pictures can be up to ${MAX_IMAGE_MB} MB each`)
      return
    }
    if (picked.length > MAX_IMAGES) {
      toast.error(`Send up to ${MAX_IMAGES} pictures at a time`)
      return
    }
    setFiles(picked)
  }
  const reopen = async () => {
    if (
      await prompt({
        title: "Reopen the design?",
        description:
          "The design, the messages and the list of players can change again, and the customer has to approve again.",
        confirmText: "Reopen",
      })
    ) {
      send.mutate({ path: "reopen", body: {} })
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">Design and messages</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            The customer sees this in their order, and approves the design or
            sends it back.
          </Text>
        </div>
        <div className="flex items-center gap-2">
          {approved_version !== null ? (
            <StatusBadge color="green">
              {`Version ${approved_version} approved`}
            </StatusBadge>
          ) : (
            latest_version !== null && (
              <StatusBadge color="orange">Not approved yet</StatusBadge>
            )
          )}
          {approved_version !== null && !isDone && (
            <Button
              size="small"
              variant="secondary"
              disabled={send.isPending}
              onClick={reopen}
            >
              Reopen
            </Button>
          )}
        </div>
      </div>

      {entries.length ? (
        <ol
          ref={list}
          tabIndex={0}
          aria-label="Messages"
          className="flex max-h-[32rem] flex-col gap-3 overflow-y-auto px-6 py-4"
        >
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} customer={customer} />
          ))}
        </ol>
      ) : (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          Nothing yet. Send a design or a message to start.
        </Text>
      )}

      {closed ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {approved_version !== null
            ? "The design is locked, so nothing can be added."
            : "This order was cancelled, so nothing can be added."}
        </Text>
      ) : (
        <form
          className="flex flex-col gap-3 px-6 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Label htmlFor="team-message" size="small">
            {files.length ? "Note with the design (optional)" : "Message"}
          </Label>
          <Textarea
            id="team-message"
            rows={3}
            maxLength={MAX_TEXT}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept="image/png,image/jpeg,image/webp"
            aria-label="Pictures of the design"
            onChange={(event) => {
              pick([...(event.target.files ?? [])])
              // So the same file can be chosen again.
              event.target.value = ""
            }}
          />
          {!!files.length && (
            <Text size="small" className="break-words">
              {files.map((file) => file.name).join(", ")}
            </Text>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="small"
              isLoading={send.isPending}
              disabled={!files.length && !text.trim()}
            >
              {files.length
                ? `Send design, version ${(latest_version ?? 0) + 1}`
                : "Send message"}
            </Button>
            <Button
              type="button"
              size="small"
              variant="secondary"
              disabled={send.isPending}
              onClick={() => picker.current?.click()}
            >
              {files.length ? "Choose other pictures" : "Add a design"}
            </Button>
            {!!files.length && (
              <Button
                type="button"
                size="small"
                variant="transparent"
                disabled={send.isPending}
                onClick={() => setFiles([])}
              >
                Remove pictures
              </Button>
            )}
          </div>
        </form>
      )}
    </Container>
  )
}
