import { HttpError } from "../utils/HttpError.js"
import { MulterError } from "multer"

// Keep implementation details and provider credentials out of HTTP responses.
export function errorHandler(error, _req, res, _next) {
  if (error instanceof MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE"
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge
        ? "Each photo must be 5 MB or smaller."
        : "Upload up to 8 photos using the photos field, without extra form fields.",
    })
  }
  if (error.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({ error: "The request body must contain valid JSON." })
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "The request body is too large." })
  }
  const status = error instanceof HttpError ? error.status : 500
  return res.status(status).json({
    error:
      status === 500 ? "An unexpected server error occurred." : error.message,
  })
}
