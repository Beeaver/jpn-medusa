"use client"

import {
  cleanName,
  cleanNumber,
  isBlank,
  MAX_NAME,
  newRow,
  parsePastedPlayers,
  PlayerRow,
  TeamJersey,
} from "@lib/util/team"
import { Button, ValidatedField } from "@xsite/common/client"
import { Plus, Trash2 } from "lucide-react"
import { ClipboardEvent, ReactElement, ReactNode } from "react"

const COLUMNS =
  "sm:grid sm:grid-cols-[1.5rem_minmax(0,1fr)_5.5rem_7.5rem_5.5rem_2.75rem] sm:gap-x-3"
const FIELD =
  "h-11 w-full border border-input bg-background px-3 text-base outline-none focus-visible:border-foreground sm:text-sm"

const Field = ({
  label,
  name,
  className,
  children,
}: {
  label: string
  name: string
  className?: string
  children: ReactElement<{ className?: string }>
}): ReactNode => (
  <label className={`block min-w-0 ${className ?? ""}`}>
    <span className="mb-1 block text-xs text-muted-foreground sm:sr-only">
      {name}
    </span>
    <ValidatedField label={label}>{children}</ValidatedField>
  </label>
)

/**
 * The players of one jersey, a row each. Has to be inside a ValidatedForm.
 * Rows left empty are ignored; a list copied from a spreadsheet can be pasted
 * into a name field.
 */
export default function PlayerRows({
  jersey,
  rows,
  onChange,
  complete = true,
  required,
}: {
  jersey: TeamJersey
  /** Only this jersey's. */
  rows: PlayerRow[]
  onChange: (rows: PlayerRow[]) => void
  /** False while saving an unfinished list. */
  complete?: boolean
  /** There has to be at least one player. */
  required?: boolean
}) {
  const update = (key: string, changes: Partial<PlayerRow>) =>
    onChange(
      rows.map((row) => (row.key === key ? { ...row, ...changes } : row))
    )

  const paste = (event: ClipboardEvent, index: number) => {
    const pasted = parsePastedPlayers(
      event.clipboardData.getData("text"),
      jersey
    )
    if (!pasted) return
    event.preventDefault()
    // Fills the empty rows from here on, and keeps everyone else.
    onChange([
      ...rows.slice(0, index),
      ...pasted,
      ...rows.slice(index).filter((row) => !isBlank(row)),
    ])
  }

  const isEmpty = rows.every(isBlank)

  return (
    <div>
      <div
        aria-hidden
        className={`hidden pb-2 text-xs text-muted-foreground ${COLUMNS}`}
      >
        <span />
        <span>Jersey name</span>
        <span>Number</span>
        <span>Size</span>
        <span>Quantity</span>
      </div>
      <ol className="divide-y divide-border border-y border-border sm:divide-y-0 sm:border-0">
        {rows.map((row, index) => {
          const who = `player ${index + 1}`
          const isNeeded =
            complete && (!isBlank(row) || (!!required && isEmpty && !index))
          return (
            <li
              key={row.key}
              className={`grid grid-cols-6 gap-x-3 gap-y-2 py-4 sm:items-start sm:py-1.5 ${COLUMNS}`}
            >
              <span className="hidden pt-3 text-sm tabular-nums text-muted-foreground sm:block">
                {index + 1}
              </span>
              <Field
                label={`Name or number of ${who}`}
                name={`Player ${index + 1}, jersey name`}
                className="col-span-4 sm:col-span-1"
              >
                <input
                  value={row.name}
                  onChange={(e) =>
                    update(row.key, { name: cleanName(e.target.value) })
                  }
                  onPaste={(e) => paste(e, index)}
                  required={isNeeded && !row.number}
                  maxLength={MAX_NAME}
                  autoComplete="off"
                  className={`${FIELD} uppercase`}
                />
              </Field>
              <Field
                label={`Number of ${who}`}
                name="Number"
                className="col-span-2 sm:col-span-1"
              >
                <input
                  value={row.number}
                  onChange={(e) =>
                    update(row.key, { number: cleanNumber(e.target.value) })
                  }
                  inputMode="numeric"
                  autoComplete="off"
                  className={FIELD}
                />
              </Field>
              <Field
                label={`size of ${who}`}
                name="Size"
                className="col-span-3 sm:col-span-1"
              >
                <select
                  value={row.variant_id ?? ""}
                  onChange={(e) =>
                    update(row.key, { variant_id: e.target.value || null })
                  }
                  required={isNeeded}
                  className={FIELD}
                >
                  <option value="">Size</option>
                  {jersey.sizes.map((size) => (
                    <option
                      key={size.variant_id}
                      value={size.variant_id}
                      disabled={size.stock === 0}
                    >
                      {size.stock === 0
                        ? `${size.title}, sold out`
                        : size.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={`Quantity for ${who}`}
                name="Quantity"
                className="col-span-2 sm:col-span-1"
              >
                <input
                  type="number"
                  min={1}
                  max={99}
                  step={1}
                  value={row.quantity || ""}
                  onChange={(e) =>
                    update(row.key, { quantity: Number(e.target.value) })
                  }
                  required={!isBlank(row)}
                  className={FIELD}
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${who}`}
                className="col-span-1 size-11 self-end rounded-none sm:self-auto"
                onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          )
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        className="mt-3 h-11 rounded-none"
        onClick={() => onChange([...rows, newRow(jersey.product_id)])}
      >
        <Plus className="size-4" />
        Add player
      </Button>
    </div>
  )
}
