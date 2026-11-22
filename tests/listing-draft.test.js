import assert from "node:assert/strict"
import test from "node:test"
import {
  createDraftStore,
  draftKey,
  parseDraft,
} from "../src/utils/listingDraft.js"

function memory() {
  const rows = new Map()
  return {
    getItem: (key) => rows.get(key) ?? null,
    setItem: (key, value) => rows.set(key, value),
    removeItem: (key) => rows.delete(key),
  }
}
test("draft survives navigation/reload with wizard details and photos, isolated by account", () => {
  const storage = memory()
  const editor = createDraftStore("seller-a", storage, () => 100)
  assert.equal(editor.getSnapshot().draft, null)
  editor.update({
    form: {
      brand: "Honda",
      model: "City",
      year: "2016",
      notes: "My own notes",
      ask: "55000",
      start: "40000",
      reserve: "48000",
      buyNowEnabled: true,
      buyNowPrice: "56000",
    },
    photos: ["d", "a"],
    step: 4,
    docs: { grant: true },
    premium: true,
  })
  const restored = createDraftStore("seller-a", storage).getSnapshot().draft
  assert.equal(restored.form.notes, "My own notes")
  assert.equal(restored.form.start, "40000")
  assert.equal(restored.form.buyNowEnabled, true)
  assert.equal(restored.step, 4)
  assert.deepEqual(restored.photos, ["d", "a"])
  assert.equal(restored.docs.grant, true)
  assert.equal(restored.premium, true)
  assert.equal(createDraftStore("seller-b", storage).getSnapshot().draft, null)
  editor.clear()
  assert.equal(storage.getItem(draftKey("seller-a")), null)
  assert.equal(createDraftStore("seller-a", storage).getSnapshot().draft, null)
})
test("late uploads merge with current edits, while cleared drafts cannot be resurrected", async () => {
  const storage = memory(),
    store = createDraftStore("seller", storage)
  store.update({ form: { notes: "First" }, photos: ["a"] })
  const generation = store.getSnapshot().generation
  const upload = () =>
    store.update(
      (current) => ({ photos: [...current.photos, "d"] }),
      generation,
    )
  store.update((current) => ({
    form: { ...current.form, notes: "Edited after navigation" },
    photos: ["b", "a"],
  }))
  upload()
  assert.deepEqual(store.getSnapshot().draft.photos, ["b", "a", "d"])
  assert.equal(store.getSnapshot().draft.form.notes, "Edited after navigation")
  const submitted = store.getSnapshot().draft
  store.update({ step: 3 })
  store.clear(submitted)
  assert.equal(
    store.getSnapshot().draft.step,
    3,
    "publish completion preserves edits made after submission",
  )
  store.clear(store.getSnapshot().draft)
  upload()
  assert.equal(store.getSnapshot().draft, null)
  store.update({ form: { notes: "A new listing" } })
  upload()
  assert.equal(store.getSnapshot().draft.form.notes, "A new listing")
  assert.deepEqual(store.getSnapshot().draft.photos, [])
})
test("invalid saved data is contained and unavailable storage reports an unsaved draft", () => {
  for (const value of [
    "{broken",
    "null",
    '{"version":3}',
    '{"version":1,"updatedAt":1,"form":[]}',
  ])
    assert.equal(parseDraft(value), null)
  const repaired = parseDraft(
    JSON.stringify({
      version: 1,
      updatedAt: 1,
      step: 99,
      form: { brand: "__proto__", model: "fake", notes: "x".repeat(4000) },
      photos: ["blob:temporary", "https://example.test/file", "a", "a"],
      docs: { grant: "yes" },
    }),
  )
  assert.equal(repaired.step, 4)
  assert.equal(repaired.form.brand, undefined)
  assert.equal(repaired.form.notes.length, 3000)
  assert.deepEqual(repaired.photos, ["a"])
  const broken = createDraftStore("seller", {
    getItem() {
      throw new Error("blocked")
    },
    setItem() {
      throw new Error("quota")
    },
    removeItem() {
      throw new Error("blocked")
    },
  })
  broken.update({ form: { notes: "Still in memory" } })
  assert.equal(broken.getSnapshot().saved, false)
  assert.equal(broken.getSnapshot().draft.form.notes, "Still in memory")
})
