"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@xsite/common/client"
import { ReactNode } from "react"

/** A button on an item in an order, which opens its details. */
export default function DetailsDialog({
  title,
  summary,
  needsAnswer,
  description,
  defaultOpen,
  children,
}: {
  title: string
  /** Next to the button. */
  summary?: string
  /** The shop is waiting for the customer. */
  needsAnswer?: boolean
  /** In the pop-up, below its title. */
  description: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1"
        data-testid="order-extra"
      >
        <DialogTrigger asChild>
          <Button
            type="button"
            variant={needsAnswer ? "default" : "outline"}
            className="h-11 rounded-none"
            aria-label={`View details: ${title}`}
          >
            View details
          </Button>
        </DialogTrigger>
        {summary && (
          <p
            className={needsAnswer ? "font-semibold" : "text-muted-foreground"}
          >
            {summary}
          </p>
        )}
      </div>
      <DialogContent className="rounded-none sm:max-w-2xl">
        <DialogHeader className="mb-5 pr-8 text-left">
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-6">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
