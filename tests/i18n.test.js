import assert from "node:assert/strict"
import test from "node:test"
import { messages } from "../src/i18n/messages.js"
import {
  translate,
  readLanguage,
  saveLanguage,
  LANGUAGE_KEY,
  LOCALES,
} from "../src/i18n/translate.js"

test("language preference persists and invalid/unavailable storage falls back safely", () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
  }
  assert.equal(readLanguage(storage), "en")
  for (const language of ["zh-Hans", "ms", "en"]) {
    saveLanguage(storage, language)
    assert.equal(readLanguage(storage), language)
    assert.equal(values.get(LANGUAGE_KEY), language)
  }
  saveLanguage(storage, "unknown")
  assert.equal(readLanguage(storage), "en")
  values.set(LANGUAGE_KEY, "corrupted")
  assert.equal(readLanguage(storage), "en")
  assert.equal(
    readLanguage({
      getItem() {
        throw new Error("Storage disabled")
      },
    }),
    "en",
  )
  assert.doesNotThrow(() =>
    saveLanguage(
      {
        setItem() {
          throw new Error("Storage disabled")
        },
      },
      "ms",
    ),
  )
  assert.equal(readLanguage(null), "en")
  assert.equal(LOCALES["zh-Hans"], "zh-Hans-MY")
  assert.equal(LOCALES.ms, "ms-MY")
})

test("translations retain prices, interpolation order and surrounding spaces", () => {
  assert.equal(translate("Browse", "zh-Hans"), "浏览")
  assert.equal(translate("Browse", "ms"), "Semak imbas")
  assert.equal(translate("Log in as buyer", "zh-Hans"), "以买家身份登录")
  assert.equal(translate("Log in as seller", "ms"), "Log masuk sebagai penjual")
  assert.equal(
    translate("Bid of RM 46,500 placed", "zh-Hans"),
    "已提交RM 46,500的出价",
  )
  assert.equal(
    translate("New customer bid of RM 46,500 on your Perodua Myvi", "zh-Hans"),
    "您的Perodua Myvi收到新的买家出价RM 46,500",
  )
  assert.equal(translate("  bids ", "ms"), "  bidaan ")
  assert.equal(
    translate("2 of 8 photos selected", "zh-Hans"),
    "已选择2张照片，最多8张",
  )
  assert.equal(translate("s", "ms"), "")
})

test("every catalogue entry has both languages and preserves all interpolation placeholders", () => {
  assert.ok(Object.keys(messages).length >= 750)
  const slots = (text) =>
    [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort()
  for (const [key, translations] of Object.entries(messages)) {
    assert.equal(translations.length, 2, key)
    for (const text of translations) {
      assert.equal(typeof text, "string", key)
      assert.ok(text.trim() || key === "s", key)
      assert.ok(!/\?{3}/.test(text), `Corrupt translation: ${key}`)
      assert.deepEqual(slots(text), slots(key), key)
    }
  }
})

test("English fallback and non-text values preserve canonical data and user identities", () => {
  const value = { type: "element", props: { value: "Auto" } }
  for (const language of ["en", "zh-Hans", "ms", "unknown"]) {
    assert.equal(translate(value, language), value)
    assert.equal(translate(45000, language), 45000)
    assert.equal(translate(false, language), false)
    assert.equal(translate(null, language), null)
    assert.equal(
      translate("Perodua Myvi 1.5 AV", language),
      "Perodua Myvi 1.5 AV",
    )
    assert.equal(
      translate("An uncatalogued API response", language),
      "An uncatalogued API response",
    )
  }
  assert.equal(translate("Buy now ·", "en"), "Buy now ·")
  assert.equal(translate("Buy now ·", "unknown"), "Buy now ·")
})
