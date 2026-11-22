import { useI18n } from "../i18n/LanguageProvider.jsx"
export const cx = (...values) => values.filter(Boolean).join(" ")

export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-sm font-semibold text-white hover:bg-navy-700 active:scale-[.98] disabled:opacity-50",
  ghost:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-5 py-3 text-sm font-semibold text-ink hover:border-navy hover:text-navy active:scale-[.98] disabled:opacity-50",
  green:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-fair px-5 py-3 text-sm font-semibold text-white hover:brightness-95 active:scale-[.98] disabled:opacity-50",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger-50 px-4 py-2.5 text-sm font-semibold text-danger hover:bg-danger hover:text-white disabled:opacity-50",
  sm: "px-3.5 !py-2 text-[13px]",
}

export const Card = ({ children, className }) => {
  const { t: tr } = useI18n()
  return (
    <div
      className={cx(
        "rounded-2xl border border-line bg-white p-5 sm:p-6",
        className,
      )}
    >
      {tr(children)}
    </div>
  )
}
