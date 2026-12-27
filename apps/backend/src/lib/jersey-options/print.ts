// Also used in the admin, so nothing from the server may be imported here.

/** The line item metadata that holds a customer's print. */
export const PRINT_KEY = "personalisation"

export type JerseyPrint = {
  name: string
  /** Text, because 07 and 7 are different on a jersey. */
  number: string
}
