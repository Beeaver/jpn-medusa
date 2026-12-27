import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Heading,
  Hint,
  Input,
  Label,
  Select,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FormEvent, useState } from "react"
import type {
  JerseyProductOptions,
  PrintSettings,
  SizeGuide,
} from "../../../lib/jersey-options/rules"
import { ProductPicker } from "../../lib/product-picker"
import { SizeGuideForm } from "../../lib/size-guide-form"
import { adminFetch } from "../../lib/staff-access"

type Setup = {
  products: Record<string, JerseyProductOptions>
  settings: PrintSettings
  size_guides: SizeGuide[]
}

const KEY = ["jersey-options"]

/** Saves, then loads the page's data again. */
const useSave = <T,>(send: (value: T) => Promise<unknown>) => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: KEY })
      toast.success("Saved. The store shows it within a minute.")
    },
    onError: (error) => toast.error(error.message),
  })
}

const JerseyOptionsPage = () => {
  const { data, error } = useQuery({
    queryKey: KEY,
    queryFn: () => adminFetch<Setup>("jersey-options"),
    retry: false,
  })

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
      <Printing settings={data.settings} />
      <SizeGuides guides={data.size_guides} />
      <Products {...data} />
    </div>
  )
}

const Printing = ({ settings }: { settings: PrintSettings }) => {
  const save = useSave((body: PrintSettings) =>
    adminFetch("jersey-options/settings", body),
  )
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? "").trim()
    save.mutate({
      print_charge: text("print_charge") ? Number(text("print_charge")) : null,
      print_note: text("print_note") || null,
    })
  }

  return (
    <Container className="px-6 py-4">
      <Heading>Name and number</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        For a customer who buys a single jersey. Team orders have their own
        printing charge.
      </Text>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="print_charge" size="small">
              Price, per jersey
            </Label>
            <Input
              id="print_charge"
              name="print_charge"
              type="number"
              min={0}
              step={1}
              defaultValue={settings.print_charge ?? ""}
            />
            <Hint>Empty means it is not offered. 0 means it is free.</Hint>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="print_note" size="small">
              Note for the customer
            </Label>
            <Input
              id="print_note"
              name="print_note"
              maxLength={200}
              defaultValue={settings.print_note ?? ""}
            />
            <Hint>For example, whether a printed jersey can be returned.</Hint>
          </div>
        </div>
        <Button
          type="submit"
          size="small"
          className="self-start"
          isLoading={save.isPending}
        >
          Save
        </Button>
      </form>
    </Container>
  )
}

const SizeGuides = ({ guides }: { guides: SizeGuide[] }) => {
  const [editing, setEditing] = useState<SizeGuide | "new">()
  const confirm = usePrompt()
  const save = useSave(({ id, ...body }: Partial<SizeGuide>) =>
    adminFetch(`jersey-options/size-guides${id ? `/${id}` : ""}`, body),
  )
  const remove = useSave((id: string) =>
    adminFetch(`jersey-options/size-guides/${id}`, undefined, "DELETE"),
  )

  const askToRemove = async (guide: SizeGuide) => {
    const isSure = await confirm({
      title: `Delete "${guide.name}"?`,
      description:
        "Products that use it show the guide for all products instead, if there is one.",
      confirmText: "Delete",
    })
    if (isSure) remove.mutate(guide.id)
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h2">Size guides</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Measurements in centimetres. A product shows its guide only when the
            table has one of its sizes.
          </Text>
        </div>
        {!editing && (
          <Button
            size="small"
            variant="secondary"
            onClick={() => setEditing("new")}
          >
            Add a size guide
          </Button>
        )}
      </div>
      {editing ? (
        <SizeGuideForm
          guide={editing === "new" ? undefined : editing}
          isSaving={save.isPending}
          onCancel={() => setEditing(undefined)}
          onSave={(guide) =>
            save.mutate(
              { ...guide, id: editing === "new" ? undefined : editing.id },
              { onSuccess: () => setEditing(undefined) },
            )
          }
        />
      ) : guides.length ? (
        guides.map((guide) => (
          <div
            key={guide.id}
            className="flex flex-wrap items-center justify-between gap-3 px-6 py-3"
          >
            <div>
              <Text size="small" weight="plus">
                {guide.name}{" "}
                {guide.is_default && (
                  <Badge size="2xsmall" color="green">
                    All products
                  </Badge>
                )}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                {guide.rows.map((row) => row.size).join(", ")}
              </Text>
            </div>
            <div className="flex gap-2">
              <Button
                size="small"
                variant="secondary"
                onClick={() => setEditing(guide)}
              >
                Edit
              </Button>
              <Button
                size="small"
                variant="transparent"
                disabled={remove.isPending}
                onClick={() => askToRemove(guide)}
              >
                Delete
              </Button>
            </div>
          </div>
        ))
      ) : (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          No size guide yet, so the store doesn't show one.
        </Text>
      )}
    </Container>
  )
}

const NO_GUIDE = "default"

const Products = ({ products, size_guides }: Setup) => {
  const [guideId, setGuideId] = useState("")
  const save = useSave(
    (body: { product_ids: string[] } & Partial<JerseyProductOptions>) =>
      adminFetch("jersey-options/products", body),
  )
  const nameOf = (id: string | null) =>
    size_guides.find((guide) => guide.id === id)?.name

  return (
    <ProductPicker
      title="Products"
      description="Choose which jerseys can have a name and number, and which products use a size guide of their own."
      marked={Object.keys(products).filter(
        (id) => products[id].personalise || products[id].size_guide_id,
      )}
      column="Options"
      setting={(id) => {
        const options = products[id]
        const guide = nameOf(options?.size_guide_id ?? null)
        return options?.personalise || guide ? (
          <span className="flex flex-wrap gap-1">
            {options.personalise && (
              <Badge size="2xsmall" color="blue">
                Name and number
              </Badge>
            )}
            {guide && <Badge size="2xsmall">{guide}</Badge>}
          </span>
        ) : undefined
      }}
      actions={(product_ids, clear) => {
        const isDisabled = !product_ids.length || save.isPending
        const apply = (changes: Partial<JerseyProductOptions>) =>
          save.mutate({ product_ids, ...changes }, { onSuccess: clear })
        return (
          <>
            <Button
              size="small"
              variant="secondary"
              disabled={isDisabled}
              onClick={() => apply({ personalise: true })}
            >
              Offer name and number
            </Button>
            <Button
              size="small"
              variant="transparent"
              disabled={isDisabled}
              onClick={() => apply({ personalise: false })}
            >
              Don't offer it
            </Button>
            {!!size_guides.length && (
              <Select
                size="small"
                value={guideId}
                disabled={isDisabled}
                onValueChange={(value) => {
                  apply({ size_guide_id: value === NO_GUIDE ? null : value })
                  setGuideId("")
                }}
              >
                <Select.Trigger className="w-44" aria-label="Set size guide">
                  <Select.Value placeholder="Set size guide" />
                </Select.Trigger>
                <Select.Content>
                  {size_guides.map((guide) => (
                    <Select.Item key={guide.id} value={guide.id}>
                      {guide.name}
                    </Select.Item>
                  ))}
                  <Select.Item value={NO_GUIDE}>
                    The guide for all products
                  </Select.Item>
                </Select.Content>
              </Select>
            )}
          </>
        )
      }}
    />
  )
}

export const config = defineRouteConfig({ label: "Size guide and printing" })

export default JerseyOptionsPage
