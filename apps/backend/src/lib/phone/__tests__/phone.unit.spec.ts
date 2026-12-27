import { isPhone } from "../phone"

it.each([
  ["9800000000", true],
  ["+977 980-0000000", true],
  ["(061) 123.4567", true],
  ["123456", false],
  ["1234567890123456", false],
  ["98000000ab", false],
  ["9800000000, 9811111111", false],
  [" ", false],
  ["", false],
  [null, false],
  [9800000000, false],
])("%p: %p", (value, valid) => {
  expect(isPhone(value)).toBe(valid)
})
