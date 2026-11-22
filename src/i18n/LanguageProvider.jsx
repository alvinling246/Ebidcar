import { createContext, useContext, useEffect, useMemo, useState } from "react"
import {
  LANGUAGE_KEY,
  LOCALES,
  readLanguage,
  saveLanguage,
  translate,
  validLanguage,
} from "./translate.js"

const LanguageContext = createContext({
  language: "en",
  locale: "en-MY",
  setLanguage: () => {},
  t: (value) => value,
})
const localStorageOrNull = () => {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
}

export function LanguageProvider({ children, initialLanguage }) {
  const [language, setLanguageState] = useState(() =>
    validLanguage(initialLanguage)
      ? initialLanguage
      : readLanguage(localStorageOrNull()),
  )
  useEffect(() => {
    document.documentElement.lang = language
    saveLanguage(localStorageOrNull(), language)
  }, [language])
  useEffect(() => {
    const sync = (event) => {
      if (event.key === LANGUAGE_KEY || event.key === null)
        setLanguageState(validLanguage(event.newValue) ? event.newValue : "en")
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])
  const value = useMemo(
    () => ({
      language,
      locale: LOCALES[language],
      setLanguage: (next) => {
        if (validLanguage(next)) setLanguageState(next)
      },
      t: (text) => translate(text, language),
    }),
    [language],
  )
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  )
}
export const useI18n = () => useContext(LanguageContext)
