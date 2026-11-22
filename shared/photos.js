export const MAX_PHOTOS = 8
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"]
export const SAMPLE_PHOTO_KEYS = ["a", "b", "c", "d", "e", "f", "i1", "i2"]
export const PHOTO_FILENAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/
export function isUploadedPhoto(reference) {
  return (
    typeof reference === "string" &&
    reference.startsWith("/uploads/photos/") &&
    PHOTO_FILENAME.test(reference.slice("/uploads/photos/".length))
  )
}
