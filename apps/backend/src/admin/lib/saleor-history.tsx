import { Text } from "@medusajs/ui"

export const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

/** "partially_returned" as "Partially returned". */
export const words = (value: unknown) => {
  const plain = text(value).replace(/[-_]+/g, " ")
  return plain && plain[0].toUpperCase() + plain.slice(1)
}

export const dateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : ""

/** Labels with their values; empty ones are left out. */
export const Rows = ({ title, rows }: { title: string; rows: [string, string][] }) => (
  <div className="flex flex-col gap-y-2 px-6 py-4">
    <Text size="small" leading="compact" weight="plus">
      {title}
    </Text>
    <dl className="grid grid-cols-[2fr_3fr] gap-x-4 gap-y-1">
      {rows
        .filter(([, value]) => value)
        .map(([label, value], index) => (
          <div key={index} className="contents">
            <dt className="txt-compact-small text-ui-fg-subtle">{label}</dt>
            <dd className="txt-compact-small min-w-0 whitespace-pre-line break-words">{value}</dd>
          </div>
        ))}
    </dl>
  </div>
)
