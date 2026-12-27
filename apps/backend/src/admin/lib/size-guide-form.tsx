import { Button, Checkbox, Hint, Input, Label, Textarea } from "@medusajs/ui"
import { FormEvent, useState } from "react"
import type { SizeGuide, SizeGuideInput } from "../../lib/jersey-options/rules"

const MAX_MEASUREMENTS = 5

/** What a new guide starts with: names to fill in, never measurements. */
const EMPTY: SizeGuideInput = {
  name: "",
  measurements: [
    { label: "Chest", help: "" },
    { label: "Length", help: "" },
  ],
  rows: ["S", "M", "L", "XL", "XXL"].map((size) => ({
    size,
    values: ["", ""],
  })),
  note: "",
  is_default: true,
}

const without = <T,>(list: T[], index: number) =>
  list.filter((_, i) => i !== index)
const replaced = <T,>(list: T[], index: number, value: T) =>
  list.map((item, i) => (i === index ? value : item))

export const SizeGuideForm = ({
  guide,
  isSaving,
  onSave,
  onCancel,
}: {
  /** Left out for a new one. */
  guide?: SizeGuide
  isSaving: boolean
  onSave: (guide: SizeGuideInput) => void
  onCancel: () => void
}) => {
  const [{ name, measurements, rows, note, is_default }, setGuide] =
    useState<SizeGuideInput>(() => {
      if (!guide) return EMPTY
      const { id: _id, ...values } = guide
      return values
    })
  const change = (changes: Partial<SizeGuideInput>) =>
    setGuide((current) => ({ ...current, ...changes }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave({ name, measurements, rows, note: note || null, is_default })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 px-6 py-4">
      <div className="flex flex-col gap-1 md:w-1/2">
        <Label htmlFor="guide-name" size="small">
          Name
        </Label>
        <Input
          id="guide-name"
          value={name}
          required
          maxLength={60}
          onChange={(e) => change({ name: e.target.value })}
        />
        <Hint>Shown to the customer, such as "Adult jerseys".</Hint>
      </div>

      <div className="flex flex-col gap-2">
        <Label size="small">Measurements</Label>
        {measurements.map((measurement, index) => (
          <div key={index} className="flex gap-2">
            <Input
              aria-label={`Measurement ${index + 1}`}
              value={measurement.label}
              required
              maxLength={30}
              onChange={(e) =>
                change({
                  measurements: replaced(measurements, index, {
                    ...measurement,
                    label: e.target.value,
                  }),
                })
              }
            />
            <div className="flex-1">
              <Input
                aria-label={`How to measure ${measurement.label}`}
                placeholder="How to measure it (optional)"
                value={measurement.help}
                maxLength={200}
                onChange={(e) =>
                  change({
                    measurements: replaced(measurements, index, {
                      ...measurement,
                      help: e.target.value,
                    }),
                  })
                }
              />
            </div>
            <Button
              type="button"
              size="small"
              variant="transparent"
              aria-label={`Remove ${measurement.label}`}
              disabled={measurements.length === 1}
              onClick={() =>
                change({
                  measurements: without(measurements, index),
                  rows: rows.map((row) => ({
                    ...row,
                    values: without(row.values, index),
                  })),
                })
              }
            >
              Remove
            </Button>
          </div>
        ))}
        {measurements.length < MAX_MEASUREMENTS && (
          <Button
            type="button"
            size="small"
            variant="secondary"
            className="self-start"
            onClick={() =>
              change({
                measurements: [...measurements, { label: "", help: "" }],
                rows: rows.map((row) => ({
                  ...row,
                  values: [...row.values, ""],
                })),
              })
            }
          >
            Add a measurement
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 overflow-x-auto">
        <Label size="small">Sizes, in centimetres</Label>
        <table className="txt-small w-full max-w-3xl text-left">
          <thead className="text-ui-fg-subtle">
            <tr>
              <th className="pb-1 pr-2 font-normal">Size</th>
              {measurements.map((measurement, index) => (
                <th key={index} className="pb-1 pr-2 font-normal">
                  {measurement.label}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const update = (changes: Partial<typeof row>) =>
                change({ rows: replaced(rows, index, { ...row, ...changes }) })
              return (
                <tr key={index}>
                  <td className="w-28 pb-2 pr-2">
                    <Input
                      aria-label={`Size ${index + 1}`}
                      value={row.size}
                      required
                      maxLength={20}
                      onChange={(e) => update({ size: e.target.value })}
                    />
                  </td>
                  {row.values.map((value, column) => (
                    <td key={column} className="pb-2 pr-2">
                      <Input
                        aria-label={`${measurements[column].label} of size ${row.size}`}
                        value={value}
                        required
                        maxLength={20}
                        onChange={(e) =>
                          update({
                            values: replaced(
                              row.values,
                              column,
                              e.target.value,
                            ),
                          })
                        }
                      />
                    </td>
                  ))}
                  <td className="w-10 pb-2">
                    <Button
                      type="button"
                      size="small"
                      variant="transparent"
                      aria-label={`Remove size ${row.size}`}
                      disabled={rows.length === 1}
                      onClick={() => change({ rows: without(rows, index) })}
                    >
                      Remove
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <Hint>
          One number or a range, such as 97-102. The size has to be written as
          on the product.
        </Hint>
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="self-start"
          onClick={() =>
            change({
              rows: [...rows, { size: "", values: measurements.map(() => "") }],
            })
          }
        >
          Add a size
        </Button>
      </div>

      <div className="flex flex-col gap-1 md:w-1/2">
        <Label htmlFor="guide-note" size="small">
          Advice below the table (optional)
        </Label>
        <Textarea
          id="guide-note"
          value={note ?? ""}
          maxLength={300}
          onChange={(e) => change({ note: e.target.value })}
        />
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id="guide-default"
          checked={is_default}
          onCheckedChange={(checked) =>
            change({ is_default: checked === true })
          }
        />
        <Label htmlFor="guide-default" size="small">
          Use for all products that have no guide of their own
        </Label>
      </div>

      <div className="flex gap-2">
        <Button type="submit" size="small" isLoading={isSaving}>
          Save size guide
        </Button>
        <Button
          type="button"
          size="small"
          variant="secondary"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
