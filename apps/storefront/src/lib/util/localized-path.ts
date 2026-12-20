/**
 * Jersey Pasal Nepal sells in one country, so public URLs carry no country
 * code (/products/x, not /np/products/x). Pages still live under
 * app/[countryCode]; the middleware rewrites to the default country.
 * Any other country (if one is ever added) keeps its /xx prefix.
 */
export const DEFAULT_COUNTRY = (
  process.env.NEXT_PUBLIC_DEFAULT_REGION || "np"
).toLowerCase()

export function localizedPath(
  countryCode: string | string[] | undefined | null,
  path: string
): string {
  const code = (
    (Array.isArray(countryCode) ? countryCode[0] : countryCode) ||
    DEFAULT_COUNTRY
  ).toLowerCase()
  const normalized = path.startsWith("/") ? path : `/${path}`

  if (code === DEFAULT_COUNTRY) {
    return normalized
  }

  return normalized === "/" ? `/${code}` : `/${code}${normalized}`
}
