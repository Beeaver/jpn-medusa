import { isEmpty } from "./isEmpty"

type ConvertToLocaleParams = {
  amount: number
  currency_code: string
  minimumFractionDigits?: number
  maximumFractionDigits?: number
  locale?: string
}

export const convertToLocale = ({
  amount,
  currency_code,
  minimumFractionDigits,
  maximumFractionDigits,
  locale = "en-US",
}: ConvertToLocaleParams) => {
  // Same wording as the xsite packages: "Rs. 2,150" rather than "NPR 2,150.00".
  if (currency_code?.toUpperCase() === "NPR") {
    return `Rs. ${new Intl.NumberFormat("en-NP", {
      minimumFractionDigits,
      maximumFractionDigits: maximumFractionDigits ?? 2,
    }).format(amount)}`
  }

  return currency_code && !isEmpty(currency_code)
    ? new Intl.NumberFormat(locale, {
        style: "currency",
        currency: currency_code,
        minimumFractionDigits,
        maximumFractionDigits,
      }).format(amount)
    : amount.toString()
}
