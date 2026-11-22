import { mkdir, writeFile, unlink } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import {
  PHOTO_FILENAME,
  PHOTO_MIME_TYPES,
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
} from "../../shared/photos.js"
import { HttpError } from "../utils/HttpError.js"

export class PhotoService {
  constructor(repository, directory) {
    this.repository = repository
    this.directory = path.resolve(directory)
  }

  async upload(files, user) {
    if (!files?.length) throw new HttpError(400, "Choose at least one photo.")
    if (files.length > MAX_PHOTOS)
      throw new HttpError(400, `Choose at most ${MAX_PHOTOS} photos.`)
    // Validate and decode the whole batch before writing anything.
    const prepared = []
    for (const file of files) {
      if (file.buffer.length > MAX_PHOTO_BYTES)
        throw new HttpError(413, "Each photo must be 5 MB or smaller.")
      if (!PHOTO_MIME_TYPES.includes(file.mimetype))
        throw new HttpError(415, "Upload JPEG, PNG, or WebP photos.")
      try {
        const image = sharp(file.buffer, {
          limitInputPixels: 25000000,
          animated: false,
        })
        const metadata = await image.metadata()
        if (
          !["jpeg", "png", "webp"].includes(metadata.format) ||
          (metadata.pages ?? 1) > 1
        )
          throw new Error("Unsupported image.")
        const { data, info } = await image
          .rotate()
          .resize({
            width: 1920,
            height: 1440,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer({ resolveWithObject: true })
        const id = randomUUID(),
          filename = `${id}.webp`
        prepared.push({
          data,
          photo: {
            id,
            filename,
            url: `/uploads/photos/${filename}`,
            width: info.width,
            height: info.height,
            bytes: info.size,
            mime: "image/webp",
            createdAt: Date.now(),
            ownerId: user?.id ?? null,
          },
        })
      } catch {
        throw new HttpError(
          415,
          "A photo could not be decoded. Use a valid JPEG, PNG, or WebP image up to 25 megapixels.",
        )
      }
    }
    await mkdir(this.directory, { recursive: true })
    const written = []
    try {
      for (const item of prepared) {
        const target = path.join(this.directory, item.photo.filename)
        await writeFile(target, item.data, { flag: "wx" })
        written.push(target)
      }
      return await this.repository.addPhotos(
        prepared.map((item) => item.photo),
        user,
      )
    } catch (error) {
      await Promise.allSettled(written.map((target) => unlink(target)))
      throw error
    }
  }

  async file(filename) {
    if (!PHOTO_FILENAME.test(filename))
      throw new HttpError(404, "Photo not found.")
    await this.repository.getPhoto(filename.slice(0, -5))
    return path.join(this.directory, filename)
  }

  async removeUnused(id, user) {
    const photo = await this.repository.removeUnusedPhoto(id, user)
    if (!PHOTO_FILENAME.test(photo.filename))
      throw new Error("Invalid stored photo filename.")
    await unlink(path.join(this.directory, photo.filename)).catch((error) => {
      if (error.code !== "ENOENT") throw error
    })
  }
}
