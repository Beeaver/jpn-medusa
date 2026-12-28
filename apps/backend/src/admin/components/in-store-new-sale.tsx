import { Minus, Plus, Trash } from "@medusajs/icons"
import {
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Label,
  Text,
} from "@medusajs/ui"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import {
  Payment,
  RecordedSale,
  SaleInput,
  SaleProduct,
  SaleResult,
  SaleVariant,
  Shop,
  toPaisa,
} from "../../lib/in-store-sales/shared"
import {
  money,
  useRefreshAfterSale,
  useUndoSale,
} from "../lib/in-store-sales"
import { adminFetch } from "../lib/staff-access"

type Line = {
  variant_id: string
  title: string
  size: string
  /** The shop's price. Null when the size has none. */
  listed: number | null
  /** As typed. */
  price: string
  quantity: number
  available: number | null
}

/** The two methods customers combine most, so it is one tap as well. */
const WAYS_TO_PAY = {
  cash: "Cash",
  phonepay: "PhonePay",
  split: "Cash + PhonePay",
  esewa: "eSewa",
  bank: "Bank",
} as const
type WayToPay = keyof typeof WAYS_TO_PAY

const EMPTY = {
  lines: [] as Line[],
  way: undefined as WayToPay | undefined,
  cash: "",
  name: "",
  phone: "",
}
const newBag = () => ({ ...EMPTY, id: crypto.randomUUID() })

/** Undefined for anything that isn't an amount of money. */
const readAmount = (text: string) =>
  /^\d+(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : undefined

export const NewSale = ({ shop }: { shop: Shop }) => {
  // The id stays with the bag, so sending it again can't sell it twice.
  const [bag, setBag] = useState(newBag)
  const [showBag, setShowBag] = useState(false)
  const [askShort, setAskShort] = useState(false)
  const [done, setDone] = useState<RecordedSale>()
  const refresh = useRefreshAfterSale()
  const undo = useUndoSale(() => setDone(undefined))

  const change = (changes: Partial<typeof EMPTY>) => {
    setAskShort(false)
    record.reset()
    setBag((current) => ({ ...current, ...changes }))
  }
  const changeLine = (id: string, changes: Partial<Line>) =>
    change({
      lines: bag.lines
        .map((l) => (l.variant_id === id ? { ...l, ...changes } : l))
        .filter((l) => l.quantity > 0),
    })
  const add = (product: SaleProduct, variant: SaleVariant) => {
    const line = bag.lines.find((l) => l.variant_id === variant.id)
    setDone(undefined)
    if (line) {
      changeLine(variant.id, { quantity: line.quantity + 1 })
      return
    }
    change({
      lines: [
        ...bag.lines,
        {
          variant_id: variant.id,
          title: product.title,
          size: variant.title,
          listed: variant.price,
          price: variant.price === null ? "" : String(variant.price),
          quantity: 1,
          available: variant.available,
        },
      ],
    })
  }

  const count = bag.lines.reduce((sum, l) => sum + l.quantity, 0)
  const total =
    bag.lines.reduce(
      (sum, l) => sum + toPaisa(readAmount(l.price) ?? 0) * l.quantity,
      0
    ) / 100
  const cash = readAmount(bag.cash)
  const phonepay =
    cash === undefined ? undefined : (toPaisa(total) - toPaisa(cash)) / 100
  const missing = bag.lines.some((l) => readAmount(l.price) === undefined)
    ? "Type a price for every item."
    : !total
    ? "The total has to be more than 0."
    : !bag.way
    ? "Choose how it was paid."
    : bag.way === "split" && !(cash && phonepay && phonepay > 0)
    ? "Type how much of it was cash."
    : undefined

  const record = useMutation({
    mutationFn: (allow_short: boolean) => {
      const payments: Payment[] =
        bag.way === "split"
          ? [
              { method: "cash", amount: cash! },
              { method: "phonepay", amount: phonepay! },
            ]
          : [{ method: bag.way!, amount: total }]
      const body: SaleInput = {
        id: bag.id,
        shop_id: shop.id,
        items: bag.lines.map((l) => {
          const price = readAmount(l.price)!
          return {
            variant_id: l.variant_id,
            quantity: l.quantity,
            ...(price === l.listed ? {} : { unit_price: price }),
          }
        }),
        payments,
        ...(bag.name.trim() || bag.phone.trim()
          ? { customer: { name: bag.name.trim(), phone: bag.phone.trim() } }
          : {}),
        ...(allow_short ? { allow_short } : {}),
      }
      return adminFetch<SaleResult>("in-store-sales", body)
    },
    onSuccess: (result) => {
      if (!result.sale) {
        setBag((current) => ({
          ...current,
          lines: current.lines.map((l) => ({
            ...l,
            available:
              result.short.find((s) => s.variant_id === l.variant_id)
                ?.available ?? l.available,
          })),
        }))
        setAskShort(true)
        return
      }
      setDone(result.sale)
      setBag(newBag())
      setAskShort(false)
      setShowBag(false)
      refresh()
    },
  })

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div
        className={`min-w-0 flex-1 flex-col gap-3 ${showBag ? "hidden lg:flex" : "flex"}`}
      >
        {done && (
          <Container
            role="status"
            className="bg-ui-tag-green-bg flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6"
          >
            <Text weight="plus" className="text-ui-tag-green-text">
              {`Sale #${done.display_id} recorded, ${money(done.total)}`}
            </Text>
            <div className="flex gap-2">
              <Button variant="secondary" asChild>
                <Link to={`/orders/${done.order_id}`}>Open order</Link>
              </Button>
              <Button
                variant="secondary"
                disabled={undo.isPending}
                onClick={() => undo.ask(done)}
              >
                Undo
              </Button>
            </div>
          </Container>
        )}
        {/* A new bag starts with an empty search box, ready to type in. */}
        <Products key={bag.id} shop={shop} lines={bag.lines} add={add} />
        {!!count && (
          <div className="sticky bottom-3 z-10 lg:hidden">
            <Button
              size="xlarge"
              className="w-full justify-between"
              onClick={() => setShowBag(true)}
            >
              <span>{`${count} ${count === 1 ? "item" : "items"}, ${money(total)}`}</span>
              <span>Take payment</span>
            </Button>
          </div>
        )}
      </div>

      <Container
        className={`divide-y p-0 lg:sticky lg:top-3 lg:block lg:w-96 lg:shrink-0 ${
          showBag ? "" : "hidden"
        }`}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Heading level="h2">{`Bag (${count})`}</Heading>
          <div className="flex gap-2">
            {!!count && (
              <Button
                size="small"
                variant="transparent"
                disabled={record.isPending}
                onClick={() => {
                  setBag(newBag())
                  setAskShort(false)
                  record.reset()
                  setShowBag(false)
                }}
              >
                Empty
              </Button>
            )}
            <Button
              size="small"
              variant="secondary"
              className="lg:hidden"
              onClick={() => setShowBag(false)}
            >
              Add more
            </Button>
          </div>
        </div>

        {!count ? (
          <Text size="small" className="text-ui-fg-subtle px-4 py-4">
            Tap a size to add it.
          </Text>
        ) : (
          <>
            {bag.lines.map((line) => (
              <BagLine
                key={line.variant_id}
                line={line}
                shop={shop}
                onChange={(changes) => changeLine(line.variant_id, changes)}
              />
            ))}

            <div className="flex flex-col gap-3 px-4 py-3">
              <div
                role="radiogroup"
                aria-label="How it was paid"
                className="grid grid-cols-2 gap-2"
              >
                {(Object.keys(WAYS_TO_PAY) as WayToPay[]).map((way) => (
                  <Button
                    key={way}
                    role="radio"
                    aria-checked={bag.way === way}
                    size="large"
                    className="w-full"
                    variant={bag.way === way ? "primary" : "secondary"}
                    onClick={() => change({ way })}
                  >
                    {WAYS_TO_PAY[way]}
                  </Button>
                ))}
              </div>
              {bag.way === "split" && (
                <div className="flex items-center gap-3">
                  <Label htmlFor="in-store-cash" className="shrink-0">
                    Cash
                  </Label>
                  <Input
                    id="in-store-cash"
                    inputMode="decimal"
                    autoFocus
                    autoComplete="off"
                    className="w-28"
                    value={bag.cash}
                    onChange={(event) => change({ cash: event.target.value })}
                  />
                  <Text size="small" className="text-ui-fg-subtle">
                    {phonepay !== undefined && phonepay > 0
                      ? `PhonePay ${money(phonepay)}`
                      : `of ${money(total)}`}
                  </Text>
                </div>
              )}
              <details>
                <summary className="txt-compact-small text-ui-fg-interactive cursor-pointer py-1">
                  Add customer (optional)
                </summary>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Input
                    placeholder="Name"
                    aria-label="Customer's name"
                    maxLength={100}
                    autoComplete="off"
                    value={bag.name}
                    onChange={(event) => change({ name: event.target.value })}
                  />
                  <Input
                    type="tel"
                    placeholder="Phone"
                    aria-label="Customer's phone"
                    maxLength={30}
                    autoComplete="off"
                    value={bag.phone}
                    onChange={(event) => change({ phone: event.target.value })}
                  />
                </div>
              </details>
            </div>

            <div className="flex flex-col gap-3 px-4 py-4">
              {askShort && (
                <Text size="small" role="alert" className="text-ui-tag-orange-text">
                  {`The stock count of ${shop.name} is too low for this sale. If you have the items in your hand, record it anyway: the count is then used up and needs a check.`}
                </Text>
              )}
              {record.error && (
                <Text size="small" role="alert" className="text-ui-fg-error">
                  {record.error.message}
                </Text>
              )}
              <Button
                size="xlarge"
                className="w-full"
                disabled={!!missing}
                isLoading={record.isPending}
                onClick={() => record.mutate(askShort)}
              >
                {`${askShort ? "Record anyway" : "Record sale"}, ${money(total)}`}
              </Button>
              {missing && (
                <Text size="small" className="text-ui-fg-subtle text-center">
                  {missing}
                </Text>
              )}
            </div>
          </>
        )}
      </Container>
    </div>
  )
}

const BagLine = ({
  line,
  shop,
  onChange,
}: {
  line: Line
  shop: Shop
  onChange: (changes: Partial<Line>) => void
}) => {
  const price = readAmount(line.price)
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <Text size="small" weight="plus">
        {`${line.title}, ${line.size}`}
      </Text>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <IconButton
            size="large"
            aria-label={line.quantity === 1 ? "Remove" : "One less"}
            onClick={() => onChange({ quantity: line.quantity - 1 })}
          >
            {line.quantity === 1 ? <Trash /> : <Minus />}
          </IconButton>
          <Text weight="plus" className="w-8 text-center">
            {line.quantity}
          </Text>
          <IconButton
            size="large"
            aria-label="One more"
            disabled={line.quantity >= 999}
            onClick={() => onChange({ quantity: line.quantity + 1 })}
          >
            <Plus />
          </IconButton>
        </div>
        <div className="flex items-center gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            NPR
          </Text>
          <Input
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Price of one ${line.title}, ${line.size}`}
            aria-invalid={price === undefined}
            className="w-24 text-right"
            value={line.price}
            onFocus={(event) => event.target.select()}
            onChange={(event) => onChange({ price: event.target.value })}
          />
        </div>
      </div>
      {price !== undefined && line.listed !== null && price !== line.listed && (
        <Text size="xsmall" className="text-ui-fg-subtle text-right">
          {`Usually ${money(line.listed)}`}
        </Text>
      )}
      {line.available !== null && line.quantity > line.available && (
        <Text size="xsmall" className="text-ui-tag-orange-text">
          {line.available
            ? `Only ${line.available} free in the stock count of ${shop.name}`
            : `None free in the stock count of ${shop.name}`}
        </Text>
      )}
    </div>
  )
}

const Products = ({
  shop,
  lines,
  add,
}: {
  shop: Shop
  lines: Line[]
  add: (product: SaleProduct, variant: SaleVariant) => void
}) => {
  const [text, setText] = useState("")
  const [q, setQ] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 200)
    return () => clearTimeout(timer)
  }, [text])

  const load = (words: string) =>
    adminFetch<{ products: SaleProduct[] }>(
      `in-store-sales/products?${new URLSearchParams({ shop_id: shop.id, q: words })}`
    )
  const { data, error, isPlaceholderData } = useQuery({
    queryKey: ["in-store-sales", "products", shop.id, q],
    queryFn: () => load(q),
    placeholderData: keepPreviousData,
  })

  /** A barcode scanner types the code and presses Enter. */
  const scan = useMutation({
    mutationFn: load,
    onSuccess: ({ products }, code) => {
      const found = products
        .flatMap((product) =>
          product.variants.map((variant) => ({ product, variant }))
        )
        .filter(({ variant }) =>
          variant.codes.some((c) => c.toLowerCase() === code.toLowerCase())
        )
      if (found.length === 1) {
        add(found[0].product, found[0].variant)
        setText("")
      } else {
        setQ(code)
      }
    },
  })

  return (
    <Container className="divide-y p-0">
      <form
        className="px-4 py-3 sm:px-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (text.trim()) {
            scan.mutate(text.trim())
          }
        }}
      >
        <Input
          type="search"
          autoFocus
          autoComplete="off"
          placeholder="Search a jersey, or scan its code"
          aria-label="Search products"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </form>
      {error || !data?.products.length ? (
        <Text size="small" className="text-ui-fg-subtle px-4 py-4 sm:px-6">
          {error
            ? error.message
            : data
            ? "Nothing matches. Try fewer words."
            : "Loading…"}
        </Text>
      ) : (
        <div className={isPlaceholderData ? "divide-y opacity-60" : "divide-y"}>
          {data.products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              lines={lines}
              add={add}
            />
          ))}
        </div>
      )}
    </Container>
  )
}

const ProductRow = ({
  product,
  lines,
  add,
}: {
  product: SaleProduct
  lines: Line[]
  add: (product: SaleProduct, variant: SaleVariant) => void
}) => {
  const prices = new Set(product.variants.map((v) => v.price))
  const [same] = prices.size === 1 ? prices : [undefined]
  return (
    <div className="flex gap-3 px-4 py-3 sm:px-6">
      <div className="bg-ui-bg-component size-14 shrink-0 overflow-hidden rounded-md">
        {product.thumbnail && (
          <img
            src={product.thumbnail}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-3 pb-2">
          <Text size="small" weight="plus">
            {product.title}
          </Text>
          <Text size="small" className="shrink-0">
            {same === undefined ? "" : same === null ? "No price" : money(same)}
          </Text>
        </div>
        <div className="flex flex-wrap gap-2">
          {product.variants.map((variant) => {
            const inBag =
              lines.find((l) => l.variant_id === variant.id)?.quantity ?? 0
            const none = variant.available === 0
            return (
              <Button
                key={variant.id}
                size="large"
                variant="secondary"
                className={`min-w-14 ${none ? "opacity-60" : ""} ${
                  inBag ? "ring-ui-border-interactive ring-2" : ""
                }`}
                aria-label={`Add ${product.title}, ${variant.title}, ${
                  variant.available === null
                    ? "stock not counted"
                    : `${variant.available} in stock`
                }`}
                onClick={() => add(product, variant)}
              >
                <span>{variant.title}</span>
                {same === undefined && (
                  <span className="text-ui-fg-subtle font-normal">
                    {variant.price === null ? "No price" : money(variant.price)}
                  </span>
                )}
                {variant.available !== null && (
                  <span className="text-ui-fg-muted font-normal">
                    {`${variant.available} left`}
                  </span>
                )}
                {!!inBag && (
                  <span className="text-ui-fg-interactive">{`+${inBag}`}</span>
                )}
              </Button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
