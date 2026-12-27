import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { JERSEY_OPTIONS_MODULE } from "../../modules/jersey-options"
import type JerseyOptionsModuleService from "../../modules/jersey-options/service"
import {
  checkSizeGuide,
  JerseyProductOptions,
  PrintSettings,
  SizeGuide,
  SizeGuideInput,
} from "./rules"

const jerseyOptions = (container: MedusaContainer) =>
  container.resolve<JerseyOptionsModuleService>(JERSEY_OPTIONS_MODULE)

const SETTINGS_ID = "jerseyset_store"

export async function getPrintSettings(
  container: MedusaContainer
): Promise<PrintSettings> {
  const [row] = await jerseyOptions(container).listJerseySettings(
    { id: SETTINGS_ID },
    { take: 1 }
  )
  return {
    print_charge: row?.print_charge ?? null,
    print_note: row?.print_note ?? null,
  }
}

export async function setPrintSettings(
  container: MedusaContainer,
  settings: PrintSettings
) {
  const service = jerseyOptions(container)
  const [row] = await service.listJerseySettings(
    { id: SETTINGS_ID },
    { take: 1 }
  )
  if (row) {
    await service.updateJerseySettings({ id: SETTINGS_ID, ...settings })
  } else {
    await service.createJerseySettings({ id: SETTINGS_ID, ...settings })
  }
}

/** Options by product id, for the products given or all of them. */
export async function listJerseyProducts(
  container: MedusaContainer,
  productIds?: string[]
): Promise<Map<string, JerseyProductOptions>> {
  const rows = await jerseyOptions(container).listJerseyProducts(
    productIds ? { product_id: productIds } : {},
    { take: null }
  )
  return new Map(
    rows.map(({ product_id, personalise, size_guide_id }) => [
      product_id,
      { personalise, size_guide_id },
    ])
  )
}

export async function setJerseyProducts(
  container: MedusaContainer,
  productIds: string[],
  changes: Partial<JerseyProductOptions>
) {
  const service = jerseyOptions(container)
  if (changes.size_guide_id) {
    await service.retrieveSizeGuide(changes.size_guide_id)
  }
  const existing = await service.listJerseyProducts(
    { product_id: productIds },
    { take: null }
  )
  const known = new Set(existing.map((row) => row.product_id))
  await service.updateJerseyProducts(
    existing.map(({ id }) => ({ id, ...changes }))
  )
  await service.createJerseyProducts(
    productIds
      .filter((id) => !known.has(id))
      .map((product_id) => ({ product_id, ...changes }))
  )
}

const toSizeGuide = (row: unknown): SizeGuide => {
  const { id, name, measurements, rows, note, is_default } = row as SizeGuide
  return { id, name, measurements, rows, note, is_default }
}

export async function listSizeGuides(
  container: MedusaContainer,
  filters: { id?: string; is_default?: boolean } = {}
): Promise<SizeGuide[]> {
  const rows = await jerseyOptions(container).listSizeGuides(filters, {
    take: null,
    order: { name: "ASC" },
  })
  return rows.map(toSizeGuide)
}

export async function saveSizeGuide(
  container: MedusaContainer,
  input: SizeGuideInput,
  id?: string
) {
  checkSizeGuide(input)
  const service = jerseyOptions(container)
  if (id) {
    await service.retrieveSizeGuide(id)
  }
  const data = {
    ...input,
    measurements: input.measurements as unknown as Record<string, unknown>,
    rows: input.rows as unknown as Record<string, unknown>,
  }
  const saved = id
    ? await service.updateSizeGuides({ id, ...data })
    : await service.createSizeGuides(data)

  if (input.is_default) {
    const others = await listSizeGuides(container, { is_default: true })
    await service.updateSizeGuides(
      others
        .filter((guide) => guide.id !== saved.id)
        .map((guide) => ({ id: guide.id, is_default: false }))
    )
  }
  return saved.id
}

/** Products that used it fall back to the default guide. */
export async function deleteSizeGuide(container: MedusaContainer, id: string) {
  const service = jerseyOptions(container)
  const products = await service.listJerseyProducts(
    { size_guide_id: id },
    { take: null }
  )
  await service.updateJerseyProducts(
    products.map((row) => ({ id: row.id, size_guide_id: null }))
  )
  await service.deleteSizeGuides(id)
}

/** The product's own guide, or else the default one. */
export async function getSizeGuide(
  container: MedusaContainer,
  options?: JerseyProductOptions
): Promise<SizeGuide | undefined> {
  const [guide] = await listSizeGuides(
    container,
    options?.size_guide_id
      ? { id: options.size_guide_id }
      : { is_default: true }
  )
  return guide
}

/** What a name and number costs on this product, or a refusal. */
export async function getPrintCharge(
  container: MedusaContainer,
  productId: string
): Promise<number> {
  const [products, { print_charge }] = await Promise.all([
    listJerseyProducts(container, [productId]),
    getPrintSettings(container),
  ])
  if (!products.get(productId)?.personalise || print_charge === null) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This jersey can't be printed with a name and number"
    )
  }
  return print_charge
}
