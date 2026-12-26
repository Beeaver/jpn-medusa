import { HttpTypes } from "@medusajs/types"
import NativeSelect, {
  NativeSelectProps,
} from "@modules/common/components/native-select"
import { forwardRef } from "react"

const CountrySelect = forwardRef<
  HTMLSelectElement,
  Omit<NativeSelectProps, "label"> & { region?: HttpTypes.StoreRegion }
>(({ region, ...props }, ref) => (
  <NativeSelect ref={ref} label="Country" {...props}>
    {region?.countries?.map(({ iso_2, display_name }) => (
      <option key={iso_2} value={iso_2}>
        {display_name}
      </option>
    ))}
  </NativeSelect>
))

CountrySelect.displayName = "CountrySelect"

export default CountrySelect
