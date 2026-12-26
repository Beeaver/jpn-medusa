import { ChevronUpDown } from "@medusajs/icons"
import { ValidatedField } from "@xsite/common/client"
import { forwardRef, SelectHTMLAttributes } from "react"

export type NativeSelectProps = {
  label: string
} & SelectHTMLAttributes<HTMLSelectElement>

/** Select with its label as the first, empty option. */
const NativeSelect = forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ label, defaultValue = "", children, ...props }, ref) => (
    <div className="relative text-base-regular">
      <ValidatedField label={label}>
        <select
          ref={ref}
          defaultValue={defaultValue}
          {...props}
          className="block h-11 w-full appearance-none rounded-md border border-ui-border-base bg-ui-bg-subtle px-4 outline-none transition-colors duration-150 hover:bg-ui-bg-field-hover focus:shadow-borders-interactive-with-active"
        >
          <option disabled value="">
            {label}
          </option>
          {children}
        </select>
      </ValidatedField>
      <span className="pointer-events-none absolute right-4 top-3.5">
        <ChevronUpDown />
      </span>
    </div>
  )
)

NativeSelect.displayName = "NativeSelect"

export default NativeSelect
