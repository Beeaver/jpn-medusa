/**
 * What the shop's product names say about a product. The catalogue came from
 * Saleor without attributes, so club, country and brand are only in the name.
 */

type Rule = [label: string, pattern: RegExp]

const CLUBS: Rule[] = [
  ["AC Milan", /\bac ?milan\b/],
  ["Ajax", /\bajax\b/],
  ["Al Nassr", /\bal ?nass?[as]r\b/],
  ["Arsenal", /\barsenal/],
  ["Aston Villa", /\baston villa\b/],
  ["Barcelona", /\b(barca|br?arcelona)\b/],
  ["Bayern Munich", /\bbayern\b/],
  ["Boca Juniors", /\bbo[ck]a juniors\b/],
  ["Chelsea", /\bchelsea\b/],
  ["Chicago Bulls", /\bchicago bulls\b/],
  ["Flamengo", /\bflamengo\b/],
  ["Golden State Warriors", /\bgolden state\b/],
  ["Inter Miami", /\b(inter ?)?miami\b(?! heat)/],
  ["Inter Milan", /\binter milan\b/],
  ["Juventus", /\bjuventus\b/],
  ["Liverpool", /\bliverpool/],
  ["Los Angeles Lakers", /\blakers\b/],
  ["Manchester City", /\b(manch[ae]ster city|man city|city man)\b/],
  ["Manchester United", /\b(manch[ae]ster united|man united|man utd)\b/],
  ["Miami Heat", /\bmiami heat\b/],
  ["Monterrey", /\bmonterrey\b/],
  ["Newcastle", /\bnewcastle\b/],
  ["PSG", /\b(psg|paris saint germain)\b/],
  ["Real Madrid", /\breal ?madrid\b/],
  ["Santos", /\bsantos\b/],
  ["Sporting CP", /\bsporting (cp|lisbon|sp)\b/],
  ["Toronto Raptors", /\braptors\b/],
]

const COUNTRIES: Rule[] = [
  ["Argentina", /\bargentina\b/],
  ["Belgium", /\bbelgium\b/],
  ["Brazil", /\bbrazil\b/],
  ["Canada", /\bcanada\b/],
  ["Croatia", /\bcroatia\b/],
  ["England", /\bengland\b/],
  ["France", /\bfrance\b/],
  ["Germany", /\bgermany\b/],
  ["India", /\bindia\b|\bindian cricket\b/],
  ["Italy", /\bitaly\b/],
  ["Japan", /\bjapan\b/],
  ["Mexico", /\bmexico\b/],
  ["Nepal", /\bnepal\b/],
  ["Netherlands", /\bnetherlands\b/],
  ["Norway", /\bnorway\b/],
  ["Portugal", /\bportugal\b/],
  ["South Korea", /\bsouth korea\b/],
  ["Spain", /\bspain\b/],
  ["Uruguay", /\buruguay\b/],
  ["USA", /\busa\b/],
]

const BRANDS: Rule[] = [
  ["Adidas", /\badd?idd?as\b|\bpredator\b|\bf50\b/],
  ["Anza", /\banza\b/],
  ["Aurora", /\baurora\b/],
  ["Cima", /\bcima\b/],
  ["Errea", /\berrea\b/],
  ["Jordan", /\bair jordan\b|\bjordan brand\b/],
  ["Kanduka", /\bkanduka\b/],
  ["Kiko", /\bkiko\b/],
  ["Medaron", /\bmedaron\b/],
  ["Mikasa", /\bmikasa\b/],
  ["Mitchell & Ness", /\bmitchell ness\b/],
  ["Mizuno", /\bmizuno\b/],
  ["Molten", /\bmolten\b/],
  ["Nike", /\bnike\b|\bmercurial\b/],
  ["Puma", /\bpuma\b/],
  ["Reusch", /\breusch\b/],
  ["Sega", /\bsega\b/],
  ["Spalding", /\bspalding\b/],
  ["TBL", /\btbl\b/],
  ["The North Face", /\bnorth face\b/],
  ["Under Armour", /\bunder armour\b/],
  ["Vixen", /\bvixen\b/],
]

const KITS: Rule[] = [
  ["Home", /\bhome ?(kit)?\b/],
  ["Away", /\baway ?(kit)?\b/],
  ["Third", /\b(third|3rd)\b/],
  ["Retro", /\bretro\b/],
  ["Training", /\btraining (kit|jacket|tracksuit)\b/],
]

const VERSIONS: Rule[] = [
  [
    "Player version",
    /\b(player s?|players) ?(grade|quality|version|replica)\b|\bp q\b/,
  ],
  ["A grade", /\ba ?grade\b/],
  ["Kids", /\bkids?\b/],
]

const match = (rules: Rule[], text: string) =>
  rules.filter(([, pattern]) => pattern.test(text)).map(([label]) => label)

/** "25/26", "2025-26" and "2025/2026" are all the 2025/26 season. */
function getSeasons(title: string) {
  const seasons = Array.from(
    title.matchAll(/\b(?:20|19)?(\d\d) ?[/\\-] ?(?:20|19)?(\d\d)\b/g)
  ).flatMap(([, from, to]) => {
    const start = Number(from)
    return (start + 1) % 100 === Number(to)
      ? `${start > 60 ? 19 : 20}${from}/${to}`
      : []
  })
  return Array.from(new Set(seasons))
}

export function readTitle(title: string) {
  const text = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

  return {
    club: match(CLUBS, text),
    country: match(COUNTRIES, text),
    brand: match(BRANDS, text),
    kit: match(KITS, text),
    version: match(VERSIONS, text),
    season: getSeasons(title),
  }
}

const LETTER_SIZES: Record<string, string> = {
  XS: "XS",
  S: "S",
  SMALL: "S",
  M: "M",
  MEDIUM: "M",
  MEDIIUM: "M",
  L: "L",
  LARGE: "L",
  XL: "XL",
  XLARGE: "XL",
  XXL: "2XL",
  "2XL": "2XL",
  "2XLARGE": "2XL",
  XXXL: "3XL",
  "3XL": "3XL",
  "4XL": "4XL",
}

export const LETTER_SIZE_ORDER = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "2XL",
  "3XL",
  "4XL",
]

const MIN_KIDS_SIZE = 6
const MAX_KIDS_SIZE = 28
const MIN_SHOE_SIZE = 35
const MAX_SHOE_SIZE = 46

/**
 * Sizes were typed by hand ("xl", "Large.", "Size,40"). This returns them in
 * one form, and leaves out variant names that are not sizes.
 */
export function readSizes(variantTitle: string | null | undefined) {
  const sizes = {
    size: [] as string[],
    shoe: [] as string[],
    kids: [] as string[],
  }
  const text = (variantTitle ?? "")
    .toUpperCase()
    .replace(/^\s*SIZE[\s,-]*/, "")
    .replace(/[\s.]+$/, "")
    .trim()

  for (const part of text.split("/")) {
    if (LETTER_SIZES[part]) {
      sizes.size.push(LETTER_SIZES[part])
    } else if (/^\d+$/.test(part)) {
      const number = Number(part)
      if (number >= MIN_SHOE_SIZE && number <= MAX_SHOE_SIZE) {
        sizes.shoe.push(part)
      } else if (number >= MIN_KIDS_SIZE && number <= MAX_KIDS_SIZE) {
        sizes.kids.push(part)
      }
    }
  }

  return sizes
}

/** Tidies names typed in capitals or with stray dots: "MUSCLES SUPPORT ." */
export function tidyName(name: string) {
  const text = name
    .replace(/\s+/g, " ")
    .replace(/[\s.]+$/, "")
    .trim()
  const isShouting = text === text.toUpperCase() && /[A-Z]{4}/.test(text)

  return isShouting
    ? text
        .toLowerCase()
        .replace(
          /(^|[\s/(-])([a-z])/g,
          (_, before, letter) => before + letter.toUpperCase()
        )
        .replace(/\bNpl\b/, "NPL")
    : text
}
