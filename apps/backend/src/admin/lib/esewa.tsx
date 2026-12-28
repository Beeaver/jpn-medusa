import { Badge, Text } from "@medusajs/ui"
import {
  EsewaPayment,
  needsAttention,
  Problem,
  PROBLEM_TITLES,
} from "../../lib/esewa/rules"

export const formatNpr = (amount: string | number) =>
  `NPR ${Number(amount).toLocaleString("en-US")}`

export const formatTime = (time: string | Date) =>
  new Date(time).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kathmandu",
  })

const BADGES: Record<string, ["green" | "grey" | "orange", string]> = {
  COMPLETE: ["green", "Paid"],
  FULL_REFUND: ["grey", "Refunded"],
  PARTIAL_REFUND: ["grey", "Partly refunded"],
}

export const PaymentBadge = ({ status }: Pick<EsewaPayment, "status">) => {
  const [color, label] = BADGES[status ?? ""] ?? ["orange", "Not confirmed"]
  return (
    <Badge size="2xsmall" color={color}>
      {label}
    </Badge>
  )
}

/** What is wrong with a payment, and what staff can do about it. */
export const PaymentProblem = ({ payment }: { payment: EsewaPayment }) => {
  if (!payment.problem) {
    return null
  }
  const title = PROBLEM_TITLES[payment.problem as Problem]
  return needsAttention(payment) ? (
    <div>
      <Text size="small" weight="plus" className="text-ui-tag-orange-text">
        {title}
      </Text>
      <Text size="small" className="text-ui-fg-subtle">
        {payment.problem === "refund"
          ? `Send ${formatNpr(payment.refund_due)} back in eSewa's merchant portal. Medusa only records refunds.`
          : payment.problem_detail}
      </Text>
    </div>
  ) : (
    <Text size="small" className="text-ui-fg-subtle">
      {`${title}. Handled by ${payment.resolved_by}.`}
    </Text>
  )
}
