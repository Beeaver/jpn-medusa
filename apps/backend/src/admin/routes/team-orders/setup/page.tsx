import {
  Badge,
  Button,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FormEvent } from "react"
import type { JerseyRole, TeamPricing } from "../../../../lib/team-orders/rules"
import { ProductPicker } from "../../../lib/product-picker"
import { adminFetch } from "../../../lib/staff-access"

type Setup = { products: Record<string, JerseyRole>; pricing: TeamPricing }

const ROLE_LABELS: Record<JerseyRole, string> = {
  player: "Team jersey",
  goalkeeper: "Goalkeeper jersey",
}

const useSetup = () =>
  useQuery({
    queryKey: ["team-orders", "setup"],
    queryFn: () => adminFetch<Setup>("team-setup"),
    retry: false,
  })

const TeamSetupPage = () => {
  const { data, error } = useSetup()

  if (!data) {
    return (
      <Container>
        <Text size="small" className="text-ui-fg-subtle">
          {error ? error.message : "Loading…"}
        </Text>
      </Container>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <Pricing pricing={data.pricing} />
      <Jerseys roles={data.products} />
    </div>
  )
}

const FIELDS: { name: keyof TeamPricing; label: string; hint: string }[] = [
  {
    name: "min_quantity",
    label: "Smallest team order",
    hint: "Jerseys in one team order. Empty means any number.",
  },
  {
    name: "printing_charge",
    label: "Printing, per jersey",
    hint: "Added to the price of each team jersey. Empty means no charge.",
  },
  {
    name: "discount_percent",
    label: "Team discount, %",
    hint: "Off the jersey's price, before printing. Empty means none.",
  },
  {
    name: "discount_from",
    label: "Discount starts at",
    hint: "Jerseys in the team order. Empty means every team order.",
  },
]

const Pricing = ({ pricing }: { pricing: TeamPricing }) => {
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (body: TeamPricing) => adminFetch("team-setup", body),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["team-orders", "setup"] })
      toast.success("Saved. New team orders use these terms.")
    },
    onError: (error) => toast.error(error.message),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (name: string) => {
      const text = String(form.get(name) ?? "").trim()
      return text ? Number(text) : null
    }
    save.mutate({
      min_quantity: value("min_quantity"),
      printing_charge: value("printing_charge"),
      discount_percent: value("discount_percent"),
      discount_from: value("discount_from"),
    })
  }

  return (
    <Container className="px-6 py-4">
      <Heading>Team order terms</Heading>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-4">
          {FIELDS.map(({ name, label, hint }) => (
            <div key={name} className="flex flex-col gap-1">
              <Label htmlFor={name} size="small">
                {label}
              </Label>
              <Input
                id={name}
                name={name}
                type="number"
                min={0}
                max={name === "discount_percent" ? 100 : undefined}
                defaultValue={pricing[name] ?? ""}
              />
              <Hint>{hint}</Hint>
            </div>
          ))}
        </div>
        <Button
          type="submit"
          size="small"
          className="self-start"
          isLoading={save.isPending}
        >
          Save terms
        </Button>
      </form>
    </Container>
  )
}

const Jerseys = ({ roles }: { roles: Setup["products"] }) => {
  const client = useQueryClient()
  const setRole = useMutation({
    mutationFn: (body: { product_ids: string[]; role: JerseyRole | null }) =>
      adminFetch("team-setup/products", body),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["team-orders", "setup"] })
      toast.success("Saved. The store shows it within a minute.")
    },
    onError: (cause) => toast.error(cause.message),
  })

  return (
    <ProductPicker
      title="Jerseys for team orders"
      description={`Team jerseys get an "Order for team" button in the store. Goalkeeper jerseys can be added to any team order.`}
      marked={Object.keys(roles)}
      column="Team orders"
      setting={(id) =>
        roles[id] && (
          <Badge
            size="2xsmall"
            color={roles[id] === "player" ? "blue" : "purple"}
          >
            {ROLE_LABELS[roles[id]]}
          </Badge>
        )
      }
      actions={(product_ids, clear) => {
        const button = (label: string, role: JerseyRole | null) => (
          <Button
            size="small"
            variant={role ? "secondary" : "transparent"}
            disabled={!product_ids.length || setRole.isPending}
            onClick={() =>
              setRole.mutate({ product_ids, role }, { onSuccess: clear })
            }
          >
            {label}
          </Button>
        )
        return (
          <>
            {button("Team jersey", "player")}
            {button("Goalkeeper jersey", "goalkeeper")}
            {button("Not for teams", null)}
          </>
        )
      }}
    />
  )
}

export default TeamSetupPage
