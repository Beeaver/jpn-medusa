import { statfs } from "fs/promises"
import path from "path"
import { Modules } from "@medusajs/framework/utils"
import { StepContext } from "../context"
import { SaleorMedia } from "../source"
import { chunk, fingerprint, mediaUrl } from "../transform"
import { MigrationError } from "../types"
import { imageHash, prepareProducts, storageKey, updateProduct } from "./products"

const PARALLEL = 4
const MAX_BYTES = 25 * 1024 * 1024
/** The server also runs the live shop, so never fill its disk. */
const MIN_FREE_BYTES = 3 * 1024 ** 3

export async function downloadImage(
  url: string
): Promise<{ content: Buffer; mimeType: string }> {
  let response: Response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  } catch {
    throw new MigrationError("The image did not download. Retry this step.")
  }
  if (!response.ok) {
    throw new MigrationError(`The image address answered ${response.status}.`)
  }
  const mimeType = (response.headers.get("content-type") ?? "").split(";")[0].trim()
  if (!mimeType.startsWith("image/")) {
    throw new MigrationError(`The address returned ${mimeType || "an unknown type"}, not an image.`)
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    throw new MigrationError("The image is larger than 25 MB.")
  }
  const content = Buffer.from(await response.arrayBuffer())
  if (!content.length || content.length > MAX_BYTES) {
    throw new MigrationError("The image is empty or larger than 25 MB.")
  }
  return { content, mimeType }
}

async function checkDisk(): Promise<void> {
  if (storageKey() !== "local") {
    return
  }
  const { bavail, bsize } = await statfs(process.cwd())
  if (bavail * bsize < MIN_FREE_BYTES) {
    throw new MigrationError(
      "Less than 3 GB of disk is free on the server, so copying stopped. Set up S3 storage or free some space."
    )
  }
}

/** Copies product images into Medusa's storage and points the products at the copies. */
export async function copyImages(ctx: StepContext): Promise<void> {
  const { container, report, settings, store } = ctx
  if (!settings.mediaBaseUrl) {
    throw new MigrationError("Enter the image address in the settings first.")
  }
  const { products, build, images } = await prepareProducts(ctx, { report: false })
  const entries = await store.load("product")
  const files = container.resolve(Modules.FILE)
  const imported = products.filter((p) => entries.has(p.id) && p.media.length)
  report.total(imported.reduce((sum, p) => sum + p.media.length, 0))

  const copy = async (media: SaleorMedia, slug: string) => {
    if (images.get(media.id)?.hash === imageHash(media.path)) {
      report.add("unchanged")
      return
    }
    try {
      const url = /^https?:\/\//.test(media.path)
        ? media.path
        : mediaUrl(settings.mediaBaseUrl, media.path)
      const { content, mimeType } = await downloadImage(url)
      const file = await files.createFiles({
        filename: path.posix.basename(media.path).replace(/[^\w.-]+/g, "-"),
        mimeType,
        content: content.toString("base64"),
        access: "public",
      })
      const isNew = !images.has(media.id)
      await store.save("image", [
        {
          saleor_id: media.id,
          medusa_id: file.id,
          hash: imageHash(media.path),
          data: { url: file.url },
        },
      ])
      report.add(isNew ? "created" : "updated")
    } catch (error) {
      report.fail(error, `Product ${slug}, image ${path.posix.basename(media.path)}`)
    }
  }

  for (const product of imported) {
    report.checkpoint()
    await checkDisk()
    for (const batch of chunk(product.media, PARALLEL)) {
      await Promise.all(batch.map((media) => copy(media, product.slug)))
    }
    const entry = entries.get(product.id)!
    const payload = build(product)
    const hash = fingerprint(payload)
    if (entry.hash !== hash) {
      try {
        await updateProduct(ctx, entry.medusa_id, payload)
        await store.save("product", [
          { saleor_id: product.id, medusa_id: entry.medusa_id, hash },
        ])
      } catch (error) {
        report.fail(error, `Product ${product.slug}`)
      }
    }
  }
}
