"use client"

import {
  cleanPrintName,
  cleanPrintNumber,
  DIALOG_FIT,
  JerseyPrint,
  MAX_PRINT_NAME,
} from "@lib/util/jersey-options"
import JerseyBack from "@modules/team/components/jersey-back"
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  ValidatedField,
  ValidatedForm,
} from "@xsite/common/client"
import { X } from "lucide-react"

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
        showCloseButton={false}
        className={`${DIALOG_FIT} rounded-none`}
      >
        <div className="flex items-start justify-between gap-4 pr-9">
          <DialogTitle className="font-display text-2xl">
            Add your name and number
          </DialogTitle>
          <span className="shrink-0 pt-1 font-semibold">{price}</span>
        </div>
        <DialogClose
          aria-label="Close"
          className="absolute right-3 top-4 flex size-10 items-center justify-center"
        >
          <X className="size-5" aria-hidden />
        </DialogClose>
        <DialogDescription className={note ? "mt-1" : "sr-only"}>
          {note || "Type what to print on the back of the jersey."}
        </DialogDescription>
        <div className="my-4 bg-muted p-4 [&>svg]:mx-auto [&>svg]:max-w-44">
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
