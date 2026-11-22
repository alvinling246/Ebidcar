import { ChevronDown, Menu } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { NavLink, useLocation } from "react-router"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { cx } from "./primitives.jsx"

const primaryLinks = [
  ["/admin", "Overview"],
  ["/admin/users", "Users"],
  ["/admin/seller-applications", "Seller applications"],
  ["/admin/moderation", "Moderation"],
  ["/admin/auctions", "Auctions"],
]

const moreLinks = [
  ["/admin/message-reports", "Message reports"],
  ["/admin/inspection-disputes", "Inspection disputes"],
  ["/account", "Account security"],
]

const navLink = ({ isActive }) =>
  cx(
    "block rounded-lg px-2.5 py-2 text-sm font-semibold",
    isActive
      ? "bg-navy-50 text-navy"
      : "text-slate2 hover:bg-navy-50 hover:text-navy",
  )

export function AdminNavigation() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const id = useId()
  const menu = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const moreActive = moreLinks.some(([to]) => to === pathname)

  useEffect(() => {
    if (!open) return
    function dismissOutside(event) {
      if (!menu.current?.contains(event.target)) setOpen(false)
    }
    function dismissOnEscape(event) {
      if (event.key !== "Escape") return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener("pointerdown", dismissOutside)
    document.addEventListener("focusin", dismissOutside)
    document.addEventListener("keydown", dismissOnEscape)
    return () => {
      document.removeEventListener("pointerdown", dismissOutside)
      document.removeEventListener("focusin", dismissOutside)
      document.removeEventListener("keydown", dismissOnEscape)
    }
  }, [open])

  return (
    <nav
      aria-label={t("Admin")}
      className="flex shrink-0 items-center gap-1 xl:ml-3"
    >
      <div className="hidden items-center gap-1 whitespace-nowrap xl:flex">
        {primaryLinks.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === "/admin"} className={navLink}>
            {t(label)}
          </NavLink>
        ))}
      </div>
      <div ref={menu} className="xl:relative">
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={cx(
            "inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-white text-sm font-semibold whitespace-nowrap hover:bg-navy-50 hover:text-navy xl:h-auto xl:w-auto xl:border-transparent xl:px-2.5 xl:py-2",
            open || moreActive ? "text-navy xl:bg-navy-50" : "text-slate2",
          )}
        >
          <Menu size={20} aria-hidden="true" className="xl:hidden" />
          <span className="sr-only xl:hidden">{t("Admin menu")}</span>
          <span className="hidden xl:inline">{t("More")}</span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className="hidden xl:block"
          />
        </button>
        <ul
          id={id}
          hidden={!open}
          className="absolute inset-x-3 top-full mt-2 max-h-[calc(100dvh-5rem)] max-w-sm overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-lg xl:inset-x-auto xl:right-0 xl:w-60"
        >
          {[...primaryLinks, ...moreLinks].map(([to, label], index) => (
            <li
              key={to}
              className={index < primaryLinks.length ? "xl:hidden" : undefined}
            >
              <NavLink
                to={to}
                end={to === "/admin"}
                className={navLink}
                onClick={() => setOpen(false)}
              >
                {t(label)}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
