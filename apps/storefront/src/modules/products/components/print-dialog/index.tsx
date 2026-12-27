"use client"

import {
  cleanPrintName,
  cleanPrintNumber,
  JerseyPrint,
  MAX_PRINT_NAME,
} from "@lib/util/jersey-options"
import JerseyBack from "@modules/team/components/jersey-back"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  ValidatedField,
  ValidatedForm,
} from "@xsite/common/client"

const FIELD =
  "h-12 w-full border border-input bg-background px-3 text-base font-semibold uppercase tracking-wide outline-none focus-visible:border-foreground"

type PrintDialogProps = {
  open: boolean
  print: JerseyPrint
  onChange: (print: JerseyPrint) => void
  /** Such as "+Rs. 500". */
  price: string
  note?: string | null
  submitLabel: string
  onSubmit: () => void
  onClose: () => void
}

/** Asks for the name and number to print, next to a drawing of the jersey. */
export default function PrintDialog({
  open,
  print: { name, number },
  onChange,
  price,
  note,
  submitLabel,
  onSubmit,
  onClose,
}: PrintDialogProps) {
  const isEmpty = !name.trim() && !number

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        showCloseButton
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-none"
      >
        <div className="flex items-start justify-between gap-4 pr-6">
          <DialogTitle className="font-display text-2xl">
            Add your name and number
          </DialogTitle>
          <span className="shrink-0 pt-1 font-semibold">{price}</span>
        </div>
        <DialogDescription className={note ? undefined : "sr-only"}>
          {note || "Type what to print on the back of the jersey."}
        </DialogDescription>
        <div className="mx-auto w-full max-w-56 bg-muted p-4">
          <JerseyBack
            {...(isEmpty
              ? { name: "Your name", number: "10" }
              : { name: name.trim(), number })}
          />
        </div>
        <ValidatedForm
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-x-3">
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-muted-foreground">
                Name
              </span>
              <ValidatedField label="Name or number">
                <input
                  value={name}
                  onChange={(e) =>
                    onChange({ name: cleanPrintName(e.target.value), number })
                  }
                  required={isEmpty}
                  maxLength={MAX_PRINT_NAME}
                  autoComplete="off"
                  className={FIELD}
                />
              </ValidatedField>
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-xs text-muted-foreground">
                Number
              </span>
              <ValidatedField label="Number">
                <input
                  value={number}
                  onChange={(e) =>
                    onChange({ name, number: cleanPrintNumber(e.target.value) })
                  }
                  inputMode="numeric"
                  autoComplete="off"
                  className={FIELD}
                />
              </ValidatedField>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            This drawing is for checking the spelling. The lettering and colours
            on your jersey will look different.
          </p>
          <Button type="submit" size="lg" className="h-11 rounded-none">
            {submitLabel}
          </Button>
        </ValidatedForm>
      </DialogContent>
    </Dialog>
  )
}
