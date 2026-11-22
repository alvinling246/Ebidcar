import { messages } from "./messages.js"

export const LANGUAGE_KEY = "ebidcar.language.v1"
export const LOCALES = Object.freeze({
  en: "en-MY",
  "zh-Hans": "zh-Hans-MY",
  ms: "ms-MY",
})
export const LANGUAGES = Object.freeze([
  { id: "en", name: "English" },
  { id: "zh-Hans", name: "中文" },
  { id: "ms", name: "Bahasa Melayu" },
])
export const validLanguage = (language) =>
  LANGUAGES.some((item) => item.id === language)
export function readLanguage(storage) {
  try {
    const saved = storage?.getItem(LANGUAGE_KEY)
    return validLanguage(saved) ? saved : "en"
  } catch {
    return "en"
  }
}
export function saveLanguage(storage, language) {
  if (!validLanguage(language)) return
  try {
    storage?.setItem(LANGUAGE_KEY, language)
  } catch {
    /* Private browsing can disable storage. */
  }
}
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const templates = Object.keys(messages)
  .filter((key) => /\{\d+\}/.test(key))
  .sort(
    (a, b) =>
      b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length,
  )
  .map((key) => ({
    key,
    expression: new RegExp(
      "^" +
        key
          .split(/\{\d+\}/)
          .map(escape)
          .join("(.*?)") +
        "$",
    ),
    slots: [...key.matchAll(/\{(\d+)\}/g)].map((match) => match[1]),
  }))
const caches = { "zh-Hans": new Map(), ms: new Map() }
export function translate(value, language = "en") {
  if (Array.isArray(value))
    return value.map((item) => translate(item, language))
  if (
    typeof value !== "string" ||
    language === "en" ||
    !validLanguage(language) ||
    !value.trim()
  )
    return value
  const key = value.replace(/\s+/g, " ").trim()
  const cache = caches[language]
  let result = cache.get(key)
  if (result === undefined) {
    const index = language === "zh-Hans" ? 0 : 1
    result = Object.hasOwn(messages, key) ? messages[key][index] : undefined
    if (result === undefined)
      for (const template of templates) {
        const match = key.match(template.expression)
        if (!match) continue
        const values = Object.fromEntries(
          template.slots.map((slot, i) => [slot, match[i + 1]]),
        )
        result = messages[template.key][index].replace(
          /\{(\d+)\}/g,
          (_, slot) => {
            const value = values[slot]
            if (value === undefined) return `{${slot}}`
            return /^(?:buyer|seller|admin|You|the buyer|\d+ (?:hours?|days?(?:\(s\))?))$/.test(
              value,
            )
              ? translate(value, language)
              : value
          },
        )
        break
      }
    if (result === undefined) result = key
    if (cache.size >= 1500) cache.clear()
    cache.set(key, result)
  }
  return value.match(/^\s*/)[0] + result + value.match(/\s*$/)[0]
}
