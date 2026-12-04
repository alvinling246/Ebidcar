import { Fragment, useState } from "react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { btn, cx } from "./primitives.jsx"

export function PaginatedList({
  items,
  label,
  children,
  pageSize = 10,
  initialItemIndex = 0,
}) {
  const { t, locale } = useI18n()
  const [selectedPage, setSelectedPage] = useState(
    () => 1 + Math.floor(Math.max(0, initialItemIndex) / pageSize),
  )
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(selectedPage, pageCount)
  if (page !== selectedPage) setSelectedPage(page)

  const offset = (page - 1) * pageSize
  const windowSize = Math.min(pageCount, 5)
  const firstNumber = Math.max(
    1,
    Math.min(page - 2, pageCount - windowSize + 1),
  )
  const pageNumbers = [
    ...new Set([
      1,
      ...Array.from({ length: windowSize }, (_, index) => firstNumber + index),
      pageCount,
    ]),
  ]

  return (
    <>
      {children(items.slice(offset, offset + pageSize), page)}
      {pageCount > 1 && (
        <nav
          aria-label={label}
          className="mt-2 flex flex-wrap items-center justify-center gap-2 border-t border-line pt-4"
        >
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setSelectedPage(page - 1)}
            className={cx(btn.ghost, btn.sm)}
          >
            {t("Previous page")}
          </button>
          {pageNumbers.map((number, index) => (
            <Fragment key={number}>
              {index > 0 && number - pageNumbers[index - 1] > 1 && (
                <span aria-hidden="true" className="px-1 text-slate2">
                  …
                </span>
              )}
              <button
                type="button"
                aria-label={t(`Go to page ${number.toLocaleString(locale)}`)}
                aria-current={number === page ? "page" : undefined}
                onClick={() => setSelectedPage(number)}
                className={cx(
                  btn.ghost,
                  btn.sm,
                  "min-w-10 tabular-nums",
                  number === page && "!border-navy !bg-navy !text-white",
                )}
              >
                {number.toLocaleString(locale)}
              </button>
            </Fragment>
          ))}
          <button
            type="button"
            disabled={page === pageCount}
            onClick={() => setSelectedPage(page + 1)}
            className={cx(btn.ghost, btn.sm)}
          >
            {t("Next page")}
          </button>
        </nav>
      )}
    </>
  )
}
