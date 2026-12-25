"use client"

import { SortSelect } from "@xsite/atom-sort-select"

export type SortOptions = "price_asc" | "price_desc" | "created_at"

const sortOptions = [
  { value: "created_at", label: "Latest arrivals" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
]

const SortProducts = ({
  "data-testid": dataTestId,
  sortBy,
  onChange,
}: {
  sortBy: SortOptions
  onChange: (value: string) => void
  "data-testid"?: string
}) => (
  <div data-testid={dataTestId}>
    <SortSelect
      label="Sort by"
      options={sortOptions}
      value={sortBy}
      onChange={onChange}
      className="[&>select]:h-10 [&>select]:rounded-none"
    />
  </div>
)

export default SortProducts
