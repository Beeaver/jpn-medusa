"use client"

import { OFFLINE_ERROR } from "@lib/constants"
import { saveTeamOrder } from "@lib/data/team"
import { useLocalizedPath } from "@lib/hooks/use-localized-path"
import { convertToLocale } from "@lib/util/money"
import {
  BagTeamOrder,
  countJerseys,
  hasOnePrice,
  isBlank,
  MAX_JERSEYS,
  newRow,
  PlayerRow,
  TeamJersey,
  TeamPricing,
  teamUnitPrice,
  toPlayers,
} from "@lib/util/team"
import ErrorMessage from "@modules/checkout/components/error-message"
import {
  Button,
  LoadingSpinner,
  ValidatedField,
  ValidatedForm,
} from "@xsite/common/client"
import { QuantityStepper } from "@xsite/atom-quantity-stepper"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import JerseyHeading from "../components/jersey-heading"
import PlayerRows from "../components/player-rows"
import TeamPreview from "../components/team-preview"

const FIRST_ROWS = 5

type TeamFormProps = {
  /** The jersey the customer came from, first. */
  jerseys: TeamJersey[]
  /** Goalkeeper jerseys that can be added. */
  goalkeepers: TeamJersey[]
  pricing: TeamPricing
  currency: string
  /** The team order in the bag that is being changed. */
  editing?: BagTeamOrder
}

/** Order for a team: fill in, check the preview, add to the bag. */
export default function TeamForm({
  jerseys: startJerseys,
  goalkeepers,
  pricing,
  currency,
  editing,
}: TeamFormProps) {
  const router = useRouter()
  const channel = useParams().countryCode as string
  const toPath = useLocalizedPath()
  const top = useRef<HTMLDivElement>(null)

  const [jerseys, setJerseys] = useState(startJerseys)
  const [withDetails, setWithDetails] = useState(
    editing ? editing.sizes_on_order : true
  )
  const [teamName, setTeamName] = useState(editing?.team_name ?? "")
  const [rows, setRows] = useState<PlayerRow[]>(() =>
    editing?.players.length
      ? editing.players.map((p) => newRow(p.product_id, p))
      : startJerseys.flatMap((jersey, index) =>
          Array.from({ length: index ? 1 : FIRST_ROWS }, () =>
            newRow(jersey.product_id)
          )
        )
  )
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      startJerseys.map((jersey) => [
        jersey.product_id,
        editing?.jerseys.find((j) => j.product_id === jersey.product_id)
          ?.quantity ?? Math.max(1, pricing.min_quantity ?? 1),
      ])
    )
  )
  const [isChecking, setIsChecking] = useState(false)
  const [error, setError] = useState<string>()
  const [isPending, setIsPending] = useState(false)

  // The step changes in place, so start reading it from the top.
  const wasChecking = useRef(false)
  useEffect(() => {
    if (wasChecking.current !== isChecking) {
      wasChecking.current = isChecking
      top.current?.focus({ preventScroll: true })
      top.current?.scrollIntoView({ block: "start" })
    }
  }, [isChecking])

  const players = toPlayers(rows)
  const ordered = jerseys
    .map(({ product_id }) => ({
      product_id,
      quantity: withDetails
        ? countJerseys(players.filter((p) => p.product_id === product_id))
        : quantities[product_id] ?? 1,
    }))
    .filter((jersey) => jersey.quantity)
  const total = countJerseys(ordered)
  const money = (amount: number) =>
    convertToLocale({ amount, currency_code: currency })

  /** Jerseys by size, or just by jersey while there are no sizes. */
  const summary = jerseys.flatMap((jersey) => {
    const line = (title: string, quantity: number, price = 0) => ({
      key: `${jersey.product_id} ${title}`,
      title: [jersey.title, title].filter(Boolean).join(", "),
      quantity,
      amount: quantity * teamUnitPrice(price, total, pricing),
    })
    return withDetails
      ? jersey.sizes.flatMap((size) => {
          const quantity = countJerseys(
            players.filter((p) => p.variant_id === size.variant_id)
          )
          return quantity ? [line(size.title, quantity, size.price)] : []
        })
      : [line("", quantities[jersey.product_id] ?? 1, jersey.sizes[0]?.price)]
  })
  const isMixedPrice = jerseys.find((jersey) => !hasOnePrice(jersey))

  const findProblem = () => {
    if (!total) {
      return "Add at least one player."
    }
    if (pricing.min_quantity && total < pricing.min_quantity) {
      return `A team order starts at ${pricing.min_quantity} jerseys. You have ${total}.`
    }
    if (total > MAX_JERSEYS) {
      return `For more than ${MAX_JERSEYS} jerseys, please contact us.`
    }
    if (!withDetails) {
      return isMixedPrice
        ? `${isMixedPrice.title} costs a different amount in some sizes, so please choose the sizes now.`
        : undefined
    }
    for (const jersey of jerseys) {
      for (const size of jersey.sizes) {
        const needed = countJerseys(
          players.filter((p) => p.variant_id === size.variant_id)
        )
        if (size.stock !== undefined && needed > size.stock) {
          return `Only ${size.stock} left of ${jersey.title} in size ${size.title}, and your list needs ${needed}. Choose another size, or contact us.`
        }
      }
    }
  }

  const check = () => {
    const problem = findProblem()
    setError(problem)
    if (!problem) setIsChecking(true)
  }

  const save = async () => {
    if (isPending) return
    setIsPending(true)
    setError(undefined)
    const result = await saveTeamOrder(channel, {
      team_name: teamName.trim(),
      jerseys: ordered,
      ...(withDetails ? { players } : {}),
      ...(editing ? { replaces: editing.id } : {}),
    }).catch(() => ({ error: OFFLINE_ERROR }))

    if (result.error) {
      setError(result.error)
      setIsPending(false)
      return
    }
    router.push(toPath("/cart"))
    router.refresh()
  }

  const addJersey = (jersey: TeamJersey) => {
    setJerseys([...jerseys, jersey])
    setRows([...rows, newRow(jersey.product_id)])
    setQuantities({ ...quantities, [jersey.product_id]: 1 })
  }
  const removeJersey = (id: string) => {
    setJerseys(jerseys.filter((j) => j.product_id !== id))
    setRows(rows.filter((row) => row.product_id !== id))
  }
  const available = goalkeepers.filter(
    (g) => !jerseys.some((j) => j.product_id === g.product_id)
  )

  const terms = [
    pricing.min_quantity && `From ${pricing.min_quantity} jerseys`,
    pricing.printing_charge &&
      `Printing ${money(pricing.printing_charge)} per jersey`,
    pricing.discount_percent &&
      `${pricing.discount_percent}% team discount${
        pricing.discount_from ? ` from ${pricing.discount_from} jerseys` : ""
      }`,
  ].filter(Boolean)

  const totals = (
    <dl className="divide-y divide-border border-y border-border text-sm">
      {summary.map((line) => (
        <div key={line.key} className="flex justify-between gap-4 py-3">
          <dt>{`${line.title} × ${line.quantity}`}</dt>
          <dd className="shrink-0 tabular-nums">{money(line.amount)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 py-3 text-base font-semibold">
        <dt>{`${total} ${total === 1 ? "jersey" : "jerseys"}`}</dt>
        <dd className="tabular-nums">
          {money(summary.reduce((sum, line) => sum + line.amount, 0))}
        </dd>
      </div>
    </dl>
  )

  return (
    <div ref={top} tabIndex={-1} className="scroll-mt-40 outline-none">
      {isChecking ? (
        <section className="flex flex-col gap-6">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">
              Check your team order
            </h1>
            <p className="mt-1 text-muted-foreground">{teamName}</p>
          </div>
          {withDetails ? (
            <TeamPreview jerseys={jerseys} players={players} />
          ) : (
            <p className="max-w-prose">
              You&apos;re ordering by quantity. After you order, we send you a
              secure link to fill in names, numbers and sizes.
            </p>
          )}
          {totals}
          <ErrorMessage error={error} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-12 rounded-none"
              disabled={isPending}
              onClick={() => {
                setError(undefined)
                setIsChecking(false)
              }}
            >
              Go back and change
            </Button>
            <Button
              type="button"
              size="lg"
              className="h-12 rounded-none"
              disabled={isPending}
              onClick={save}
            >
              {isPending ? (
                <span>
                  <LoadingSpinner />
                  Adding to your bag…
                </span>
              ) : editing ? (
                "Update the bag"
              ) : (
                "Add to bag"
              )}
            </Button>
          </div>
        </section>
      ) : (
        <ValidatedForm
          className="flex flex-col gap-8"
          onSubmit={(event) => {
            event.preventDefault()
            check()
          }}
        >
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">
              Order for your team
            </h1>
            {terms.length > 0 && (
              <p className="mt-1 text-muted-foreground">{terms.join(" · ")}</p>
            )}
          </div>

          <label className="block max-w-md">
            <span className="mb-1 block text-sm font-medium">Team name</span>
            <ValidatedField label="Team name">
              <input
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                required
                maxLength={60}
                autoComplete="organization"
                className="h-11 w-full border border-input bg-background px-3 text-base outline-none focus-visible:border-foreground"
              />
            </ValidatedField>
          </label>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              Names, numbers and sizes
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  value: true,
                  title: "Fill in now",
                  text: "Enter each player, and check a preview before you order.",
                },
                {
                  value: false,
                  title: "Order by quantity",
                  text: "Tell us how many. We send you a link to fill in the players after you order.",
                },
              ].map((option) => (
                <label
                  key={option.title}
                  className="flex cursor-pointer gap-3 border border-border p-4 has-[:checked]:border-foreground"
                >
                  <input
                    type="radio"
                    name="details"
                    checked={withDetails === option.value}
                    onChange={() => {
                      setWithDetails(option.value)
                      setError(undefined)
                    }}
                    className="mt-1 size-4 accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{option.title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {option.text}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {jerseys.map((jersey, index) => {
            const own = rows.filter((r) => r.product_id === jersey.product_id)
            return (
              <section
                key={jersey.product_id}
                aria-label={jersey.title}
                className="flex flex-col gap-4 border-t border-border pt-6"
              >
                <JerseyHeading
                  jersey={jersey}
                  note={
                    withDetails && !own.every(isBlank)
                      ? `${countJerseys(toPlayers(own))} in your list`
                      : undefined
                  }
                >
                  {index > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11 rounded-none"
                      onClick={() => removeJersey(jersey.product_id)}
                    >
                      Remove
                    </Button>
                  )}
                </JerseyHeading>
                {withDetails ? (
                  <PlayerRows
                    jersey={jersey}
                    rows={own}
                    required={!index && rows.every(isBlank)}
                    onChange={(next) =>
                      setRows([
                        ...rows.filter(
                          (r) => r.product_id !== jersey.product_id
                        ),
                        ...next,
                      ])
                    }
                  />
                ) : (
                  <div className="flex items-center gap-4">
                    <span className="text-sm font-medium">Quantity</span>
                    <QuantityStepper
                      value={quantities[jersey.product_id] ?? 1}
                      min={1}
                      max={MAX_JERSEYS}
                      onChange={(quantity) =>
                        setQuantities({
                          ...quantities,
                          [jersey.product_id]: quantity,
                        })
                      }
                    />
                  </div>
                )}
              </section>
            )
          })}

          {available.length > 0 && (
            <label className="block max-w-md border-t border-border pt-6">
              <span className="mb-1 block text-sm font-medium">
                Add a goalkeeper jersey
              </span>
              <select
                value=""
                onChange={(event) => {
                  const jersey = available.find(
                    (g) => g.product_id === event.target.value
                  )
                  if (jersey) addJersey(jersey)
                }}
                className="h-11 w-full border border-input bg-background px-3 text-base sm:text-sm"
              >
                <option value="">Choose a jersey</option>
                {available.map((jersey) => (
                  <option key={jersey.product_id} value={jersey.product_id}>
                    {jersey.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex flex-col gap-4">
            {withDetails && (
              <p className="text-sm text-muted-foreground">
                Empty rows are left out. You can also copy names, numbers, sizes
                and quantities from a spreadsheet and paste them into a name
                field.
              </p>
            )}
            {total > 0 && totals}
            <ErrorMessage error={error} />
            <Button
              type="submit"
              size="lg"
              className="h-12 rounded-none sm:self-start"
            >
              {withDetails ? "Preview names and numbers" : "Check the order"}
            </Button>
          </div>
        </ValidatedForm>
      )}
    </div>
  )
}
