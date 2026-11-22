import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useState } from "react"
import { ArrowLeft, ArrowRight, Star, Trash2, Upload } from "lucide-react"
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_MIME_TYPES,
} from "../../shared/photos.js"
import { uploadPhotos } from "../services/api.js"
import { img } from "../data/demo.js"
import { btn, cx } from "./primitives.jsx"

export function PhotoPicker({
  photos,
  onChange,
  onBusyChange,
  disabled = false,
  allowSamples = false,
}) {
  const { t: tr } = useI18n()

  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const busy = uploading || disabled

  async function addFiles(files) {
    if (busy || !files.length) return
    setError("")
    if (photos.length + files.length > MAX_PHOTOS) {
      setError(`Choose at most ${MAX_PHOTOS} photos per listing.`)
      return
    }
    if (
      files.some(
        (file) =>
          !PHOTO_MIME_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES,
      )
    ) {
      setError("Choose JPEG, PNG, or WebP photos, each 5 MB or smaller.")
      return
    }
    setUploading(true)
    onBusyChange?.(true)
    try {
      const result = await uploadPhotos(files)
      onChange((current) =>
        [
          ...new Set([...current, ...result.photos.map((photo) => photo.url)]),
        ].slice(0, MAX_PHOTOS),
      )
    } catch (failure) {
      setError(failure.message)
    } finally {
      setUploading(false)
      onBusyChange?.(false)
    }
  }

  function move(index, destination) {
    const next = [...photos]
    const [photo] = next.splice(index, 1)
    next.splice(destination, 0, photo)
    onChange(next)
  }

  return (
    <div aria-busy={uploading}>
      <label
        className={cx(
          "grid place-items-center rounded-2xl border-2 border-dashed border-line bg-canvas px-6 py-9 text-center",
          busy ? "opacity-60" : "cursor-pointer hover:border-navy",
        )}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void addFiles([...event.dataTransfer.files])
        }}
      >
        <Upload className="text-navy" />
        <span className="mt-3 font-semibold">
          {tr(
            uploading
              ? "Uploading photos…"
              : "Drop photos here or click to upload",
          )}
        </span>
        <span className="mt-1 text-sm text-slate2">
          {tr("1–8 photos · JPEG, PNG, or WebP · 5 MB each")}
        </span>
        <span className="mt-1 text-xs text-slate2">
          {tr(
            "Include the front, rear, sides, interior, and odometer. The first photo is the cover.",
          )}
        </span>
        <input
          type="file"
          aria-label={tr("Upload car photos")}
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          disabled={busy || photos.length >= MAX_PHOTOS}
          onChange={(event) => {
            const files = [...event.target.files]
            event.target.value = ""
            void addFiles(files)
          }}
        />
      </label>
      {tr(
        allowSamples && (
          <button
            type="button"
            disabled={busy}
            className="mt-3 text-sm font-semibold text-navy hover:underline disabled:opacity-50"
            onClick={() => {
              setError("")
              onChange(["d", "e", "i1", "i2"])
            }}
          >
            {tr("Use 4 sample photos")}
          </button>
        ),
      )}
      <p role="status" aria-live="polite" className="mt-3 text-sm text-slate2">
        {tr(
          uploading
            ? "Processing and saving your photos…"
            : `${photos.length} of ${MAX_PHOTOS} photos selected`,
        )}
      </p>
      {tr(
        error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {tr(error)}
          </p>
        ),
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tr(
          photos.map((photo, index) => (
            <div
              key={photo}
              className="overflow-hidden rounded-xl border border-line bg-white"
            >
              <div className="relative">
                <img
                  src={img(photo, 400, 300)}
                  alt={tr(`Car photo ${index + 1}`)}
                  className="aspect-[4/3] w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.onerror = null
                    event.currentTarget.src = "/images/car-placeholder.svg"
                  }}
                />
                {tr(
                  index === 0 && (
                    <span className="absolute left-2 top-2 rounded-full bg-navy px-2 py-1 text-[11px] font-bold text-white">
                      {tr("Cover")}
                    </span>
                  ),
                )}
              </div>
              <div className="flex flex-wrap gap-1 p-2">
                <button
                  type="button"
                  className={cx(btn.ghost, "!p-2")}
                  disabled={busy || index === 0}
                  aria-label={tr(`Make photo ${index + 1} the cover`)}
                  onClick={() => move(index, 0)}
                >
                  <Star size={14} />
                </button>
                <button
                  type="button"
                  className={cx(btn.ghost, "!p-2")}
                  disabled={busy || index === 0}
                  aria-label={tr(`Move photo ${index + 1} left`)}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowLeft size={14} />
                </button>
                <button
                  type="button"
                  className={cx(btn.ghost, "!p-2")}
                  disabled={busy || index === photos.length - 1}
                  aria-label={tr(`Move photo ${index + 1} right`)}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className={cx(btn.danger, "!p-2")}
                  disabled={busy}
                  aria-label={tr(`Remove photo ${index + 1}`)}
                  onClick={() =>
                    onChange(photos.filter((_, at) => at !== index))
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          )),
        )}
      </div>
    </div>
  )
}
