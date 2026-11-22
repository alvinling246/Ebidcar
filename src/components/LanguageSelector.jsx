import { Globe } from "lucide-react"
import { useId } from "react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { LANGUAGES } from "../i18n/translate.js"

export function LanguageSelector() {
  const { language, setLanguage, t } = useI18n()
  const id = useId()
  return (
    <div className="relative shrink-0">
      <label htmlFor={id} className="sr-only">
        {t("Language")}
      </label>
      <Globe
        aria-hidden="true"
        size={15}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-navy"
      />
      <select
        id={id}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
        className="h-10 max-w-[102px] rounded-xl border border-line bg-white pl-8 pr-2 text-xs font-semibold text-navy sm:max-w-[164px] sm:text-sm"
      >
        {LANGUAGES.map((item) => (
          <option key={item.id} value={item.id} lang={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </div>
  )
}
