import {
  SAMPLE_PHOTO_KEYS,
  isUploadedPhoto,
  MAX_PHOTOS,
} from "../../shared/photos.js"
import { VEHICLE_MODELS } from "../../shared/vehicles.js"

export const draftKey = (accountId) => `ebidcar.listing-draft.v1:${accountId}`
const fields = [
  "brand",
  "model",
  "variant",
  "year",
  "mileage",
  "engine",
  "state",
  "trans",
  "fuel",
  "location",
  "colour",
  "cond",
  "notes",
  "dur",
  "start",
  "reserve",
  "ask",
  "buyNowPrice",
]

export function parseDraft(value) {
  try {
    const row = JSON.parse(value)
    if (
      row?.version !== 1 ||
      !Number.isFinite(row.updatedAt) ||
      !row.form ||
      typeof row.form !== "object" ||
      Array.isArray(row.form)
    )
      return null
    const form = Object.fromEntries(
      fields
        .filter((key) => typeof row.form[key] === "string")
        .map((key) => [
          key,
          row.form[key].slice(0, key === "notes" ? 3000 : 200),
        ]),
    )
    if (form.brand && !Object.hasOwn(VEHICLE_MODELS, form.brand)) {
      delete form.brand
      delete form.model
    }
    if (
      form.model &&
      !VEHICLE_MODELS[form.brand ?? "Perodua"].includes(form.model)
    )
      delete form.model
    for (const key of ["accident", "buyNowEnabled"])
      if (typeof row.form[key] === "boolean") form[key] = row.form[key]
    return {
      version: 1,
      updatedAt: row.updatedAt,
      form,
      step: Number.isInteger(row.step) ? Math.max(0, Math.min(4, row.step)) : 0,
      photos: Array.isArray(row.photos)
        ? [
            ...new Set(
              row.photos.filter(
                (photo) =>
                  SAMPLE_PHOTO_KEYS.includes(photo) || isUploadedPhoto(photo),
              ),
            ),
          ].slice(0, MAX_PHOTOS)
        : [],
      premium: row.premium === true,
      docs: Object.fromEntries(
        ["grant", "tax", "svc"].map((key) => [key, row.docs?.[key] === true]),
      ),
    }
  } catch {
    return null
  }
}

// Writes happen in event handlers, so navigation does not race an autosave timer.
// A shared store also accepts completed uploads after the form has unmounted.
export function createDraftStore(accountId, storage, now = Date.now) {
  let draft = null,
    saved = true
  try {
    draft = accountId ? parseDraft(storage?.getItem(draftKey(accountId))) : null
  } catch {
    saved = false
  }
  let generation = 0
  let snapshot = { draft, saved, generation }
  const listeners = new Set()
  const notify = () => {
    snapshot = { draft, saved, generation }
    listeners.forEach((listener) => listener())
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    update(patch, expectedGeneration = generation) {
      if (!accountId || expectedGeneration !== generation) return
      const previous = draft ?? {
        version: 1,
        form: {},
        photos: [],
        docs: {},
        step: 0,
        premium: false,
      }
      const changes = typeof patch === "function" ? patch(previous) : patch
      draft = { ...previous, ...changes, version: 1, updatedAt: now() }
      try {
        if (!storage) throw new Error("Storage unavailable")
        storage.setItem(draftKey(accountId), JSON.stringify(draft))
        saved = true
      } catch {
        saved = false
      }
      notify()
    },
    clear(expectedDraft) {
      if (expectedDraft !== undefined && draft !== expectedDraft) return
      generation++
      draft = null
      try {
        if (!storage) throw new Error("Storage unavailable")
        storage.removeItem(draftKey(accountId))
        saved = true
      } catch {
        saved = false
      }
      notify()
    },
  }
}
