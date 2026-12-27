import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import multer from "multer"
import { MAX_IMAGE_MB, MAX_IMAGES } from "./limits"
import { invalid } from "./rules"

// Kept in memory, as Medusa does for its own uploads.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: MAX_IMAGES, fileSize: MAX_IMAGE_MB * 1024 * 1024 },
}).array("files")

/** Reads a design's pictures into `req.files`. */
export function designUpload(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  upload(req as any, res as any, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return next(
        invalid(
          error.code === "LIMIT_FILE_SIZE"
            ? `Pictures can be up to ${MAX_IMAGE_MB} MB each`
            : `Send up to ${MAX_IMAGES} pictures at a time`
        )
      )
    }
    next(error as Error)
  })
}

const FORMATS = [
  { ext: "png", mimeType: "image/png", at: 0, bytes: "89504e470d0a1a0a" },
  { ext: "jpg", mimeType: "image/jpeg", at: 0, bytes: "ffd8ff" },
  { ext: "webp", mimeType: "image/webp", at: 8, bytes: "57454250" },
]

/**
 * The format by content, because a name can say anything and a page or script
 * must never be served from the shop's address.
 */
export const imageFormat = (content: Buffer) =>
  FORMATS.find(
    ({ at, bytes }) =>
      content.subarray(at, at + bytes.length / 2).toString("hex") === bytes
  )
