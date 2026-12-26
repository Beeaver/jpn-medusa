"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import { saveTeamLink } from "@lib/data/team"
import {
  countJerseys,
  isBlank,
  newRow,
  PlayerRow,
  TeamLink,
  toPlayers,
} from "@lib/util/team"
import ErrorMessage from "@modules/checkout/components/error-message"
import { Button, LoadingSpinner, ValidatedForm } from "@xsite/common/client"
import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import JerseyHeading from "../components/jersey-heading"
import PlayerRows from "../components/player-rows"
import TeamPreview from "../components/team-preview"

/** The saved players, with an empty row for every jersey still to fill in. */
const toRows = ({ jerseys, players }: TeamLink): PlayerRow[] =>
  jerseys.flatMap(({ product_id, quantity }) => {
    const own = players.filter((p) => p.product_id === product_id)
    return [
      ...own.map((p) => newRow(product_id, p)),
      ...Array.from({ length: Math.max(0, quantity - countJerseys(own)) }, () =>
        newRow(product_id)
      ),
    ]
  })

/** Behind the link from the shop: the team fills in who gets which jersey. */
export default function TeamLinkForm({
  token,
  team: initialTeam,
}: {
  token: string
  team: TeamLink
}) {
  const [team, setTeam] = useState(initialTeam)
  const [rows, setRows] = useState(() => toRows(initialTeam))
  const [step, setStep] = useState<"edit" | "check" | "sent">(
    initialTeam.submitted || initialTeam.locked ? "sent" : "edit"
  )
  const [pending, setPending] = useState<"save" | "send">()
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  const players = toPlayers(rows)
  const goTo = (next: typeof step) => {
    flushSync(() => {
      setError(undefined)
      setSaved(false)
      setStep(next)
    })
    top.current?.focus({ preventScroll: true })
    top.current?.scrollIntoView({ block: "start" })
  }

  const countOf = (productId: string) =>
    countJerseys(players.filter((p) => p.product_id === productId))

  const check = () => {
    const off = team.jerseys.find((j) => countOf(j.product_id) !== j.quantity)
    if (off) {
      setSaved(false)
      setError(
        `${off.title}: ${off.quantity} ordered, and your list has ${countOf(
          off.product_id
        )}. Save it to finish later, or change the list.`
      )
      return
    }
    goTo("check")
  }

  const save = async (submit: boolean) => {
    if (pending) return
    setPending(submit ? "send" : "save")
    setError(undefined)
    setSaved(false)
    const result = await saveTeamLink(token, {
      revision: team.revision,
      players,
      submit,
    }).catch(() => ({ error: OFFLINE_ERROR, team: undefined }))
    setPending(undefined)

    if (!result.team) {
      setError(result.error)
      return
    }
    setTeam(result.team)
    if (submit) {
      goTo("sent")
    } else {
      setSaved(true)
    }
  }

  return (
    <div
      ref={top}
      tabIndex={-1}
      className="flex scroll-mt-40 flex-col gap-8 outline-none"
    >
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">{team.team_name}</h1>
        <p className="mt-1 text-muted-foreground">
          {`Order ${team.order_number}. Open until ${new Intl.DateTimeFormat(
            "en-GB",
            { dateStyle: "long", timeZone: "Asia/Kathmandu" }
          ).format(new Date(team.expires_at))}.`}
        </p>
      </div>

      {step === "edit" ? (
        <ValidatedForm
          className="flex flex-col gap-8"
          onSubmit={(event) => {
            event.preventDefault()
            check()
          }}
        >
          <p className="max-w-prose">
            Fill in a name, number and size for each jersey. You can also copy
            them from a spreadsheet and paste them into a name field.
          </p>
          {team.jerseys.map((jersey, index) => {
            const own = rows.filter((r) => r.product_id === jersey.product_id)
            return (
              <section
                key={jersey.product_id}
                aria-label={jersey.title}
                className="flex flex-col gap-4 border-t border-border pt-6"
              >
                <JerseyHeading
                  jersey={jersey}
                  note={`${countOf(jersey.product_id)} of ${
                    jersey.quantity
                  } filled in`}
                />
                <PlayerRows
                  jersey={jersey}
                  rows={own}
                  required={!index && rows.every(isBlank)}
                  onChange={(next) => {
                    setSaved(false)
                    setRows([
                      ...rows.filter((r) => r.product_id !== jersey.product_id),
                      ...next,
                    ])
                  }}
                />
              </section>
            )
          })}
          <div>
            <ErrorMessage error={error} />
            <p role="status" className="pb-3 text-sm font-medium">
              {saved && "Saved. You can finish later with the same link."}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-end">
              <Button
                type="submit"
                size="lg"
                className="h-12 rounded-none"
                disabled={!!pending}
              >
                Preview names and numbers
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-12 rounded-none"
                disabled={!!pending}
                onClick={() => save(false)}
              >
                {pending === "save" ? (
                  <span>
                    <LoadingSpinner />
                    Saving…
                  </span>
                ) : (
                  "Save and finish later"
                )}
              </Button>
            </div>
          </div>
        </ValidatedForm>
      ) : (
        <section className="flex flex-col gap-6">
          {step === "sent" && (
            <div role="status" className="border border-border bg-muted p-4">
              <p className="font-semibold">Your list is with the shop.</p>
              <p className="text-sm text-muted-foreground">
                {team.locked
                  ? "The design is approved, so the list can't change any more. Contact us if something is wrong."
                  : "You can still change it until we confirm it for printing."}
              </p>
            </div>
          )}
          <TeamPreview jerseys={team.jerseys} players={players} />
          <ErrorMessage error={error} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            {!team.locked && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-12 rounded-none"
                disabled={!!pending}
                onClick={() => goTo("edit")}
              >
                Change the list
              </Button>
            )}
            {step === "check" && (
              <Button
                type="button"
                size="lg"
                className="h-12 rounded-none"
                disabled={!!pending}
                onClick={() => save(true)}
              >
                {pending === "send" ? (
                  <span>
                    <LoadingSpinner />
                    Sending…
                  </span>
                ) : (
                  "Send to the shop"
                )}
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
