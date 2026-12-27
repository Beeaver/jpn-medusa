/** The backend's rule too: digits from any country, as customers write them. */
export const isPhone = (value: string) =>
  /^\+?\d{7,15}$/.test(value.replace(/[\s().-]/g, ""))

export const INVALID_PHONE = "Please enter a valid phone number."
