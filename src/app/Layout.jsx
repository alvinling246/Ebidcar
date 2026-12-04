import { useEffect } from "react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router"
import { AlertTriangle, Bell, LogOut, Settings } from "lucide-react"
import { canSell } from "../../shared/accounts.js"
import { AdminNavigation } from "../components/AdminNavigation.jsx"
import { BrandLogo } from "../components/BrandLogo.jsx"
import { LanguageSelector } from "../components/LanguageSelector.jsx"
import { btn, cx } from "../components/primitives.jsx"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"

export function Layout() {
  const { t: tr } = useI18n()

  const { role, user, setWorkspace, logout, flash, notifs, toast, unreadFor } =
    useApp()
  const nav = useNavigate()
  const loc = useLocation()
  useEffect(() => {
    if (
      loc.pathname.startsWith("/seller") &&
      loc.pathname !== "/seller/apply" &&
      canSell(user)
    )
      setWorkspace?.("seller")
    else if (
      /^\/(browse|car|auction|profile|compare|favourites)(\/|$)/.test(
        loc.pathname,
      ) ||
      loc.pathname === "/seller/apply"
    )
      setWorkspace?.("buyer")
  }, [loc.pathname, user?.id, user?.sellerApproved])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const isAdmin = role === "admin"
  const audience = role === "seller" ? "seller" : "buyer"
  const unread = notifs.filter(
    (n) => !n.read && (n.audience === audience || n.audience === "account"),
  ).length
  const links =
    role === "buyer"
      ? [
          ["/browse", "Browse"],
          ["/compare", "Compare"],
          ["/favourites", "Saved"],
          ["/messages", "Messages"],
          ["/profile", "My bids"],
          [
            canSell(user) ? "/seller" : "/seller/apply",
            canSell(user) ? "Seller dashboard" : "Become a seller",
          ],
        ]
      : role === "seller"
        ? [
            ["/seller", "Dashboard"],
            ["/seller/new", "Create listing"],
            ["/messages", "Messages"],
            ["/profile", "My bids"],
            ["/browse", "Buy cars"],
          ]
        : [
            ["/browse", "Browse cars"],
            ["/compare", "Compare"],
          ]
  const mu = role === "buyer" || role === "seller" ? unreadFor(role) : 0
  const lc = ({ isActive }) =>
    cx(
      "whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold",
      isActive ? "bg-navy-50 text-navy" : "text-slate2 hover:text-navy",
    )
  const navigationLinks = links.map(([to, label]) => (
    <NavLink key={to} to={to} end={to === "/seller"} className={lc}>
      {tr(label)}
      {to === "/messages" && mu > 0 && (
        <span className="ml-1.5 rounded-full bg-hot px-1.5 py-0.5 text-[10px] font-bold text-white">
          {tr(mu)}
        </span>
      )}
    </NavLink>
  ))
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-2 px-3 sm:gap-3 sm:px-8">
          <Link
            to={role === "seller" ? "/seller" : isAdmin ? "/admin" : "/"}
            className="w-[27vw] min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy sm:w-40"
          >
            <BrandLogo className="w-full" />
          </Link>
          {tr(
            isAdmin && (
              <span className="hidden shrink-0 rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold text-white sm:inline">
                {tr("ADMIN")}
              </span>
            ),
          )}
          {isAdmin ? (
            <AdminNavigation key={loc.pathname} />
          ) : (
            <nav className="ml-3 hidden min-w-0 gap-1 overflow-x-auto xl:flex">
              {navigationLinks}
            </nav>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <LanguageSelector />
            {tr(
              role && !isAdmin && (
                <Link
                  to="/notifications"
                  aria-label={tr("Notifications")}
                  className="relative grid h-10 w-10 place-items-center rounded-xl hover:bg-navy-50"
                >
                  <Bell size={20} className="text-ink" />
                  {tr(
                    unread > 0 && (
                      <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-hot px-1 text-[10px] font-bold text-white">
                        {tr(unread)}
                      </span>
                    ),
                  )}
                </Link>
              ),
            )}
            {role && !isAdmin && (
              <NavLink
                to="/account"
                aria-label={tr("Account settings")}
                title={tr("Account settings")}
                className={({ isActive }) =>
                  cx(
                    "grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy",
                    isActive
                      ? "bg-navy-50 text-navy"
                      : "bg-white text-ink hover:bg-navy-50",
                  )
                }
              >
                <Settings size={20} aria-hidden="true" />
              </NavLink>
            )}
            {tr(
              role ? (
                <button
                  type="button"
                  aria-label={tr("Log out")}
                  title={tr("Log out")}
                  onClick={async () => {
                    try {
                      await logout()
                      nav("/")
                    } catch (error) {
                      flash(error.message)
                    }
                  }}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-white text-ink hover:bg-navy-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
                >
                  <LogOut size={20} aria-hidden="true" />
                </button>
              ) : (
                <>
                  <Link
                    to="/auth"
                    className={cx(btn.ghost, btn.sm, "max-sm:hidden")}
                  >
                    {tr("Log in")}
                  </Link>
                  <Link
                    to="/auth?mode=register"
                    className={cx(btn.primary, btn.sm)}
                  >
                    {tr("Register")}
                  </Link>
                </>
              ),
            )}
          </div>
        </div>
        {!isAdmin && (
          <nav className="flex gap-1 overflow-x-auto border-t border-line px-3 py-1.5 xl:hidden">
            {navigationLinks}
            {!role && (
              <NavLink
                to="/auth"
                className={(state) => cx(lc(state), "ml-auto sm:hidden")}
              >
                {tr("Log in")}
              </NavLink>
            )}
          </nav>
        )}
      </header>
      {user?.suspension && (role === "buyer" || role === "seller") && (
        <div className="mx-auto max-w-[1360px] px-4 pt-5 sm:px-8">
          <section
            aria-labelledby="account-suspension-title"
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger-50 px-4 py-3"
          >
            <div
              role="status"
              className="flex min-w-0 basis-full items-start gap-3 sm:flex-1"
            >
              <AlertTriangle
                size={19}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-danger"
              />
              <div className="min-w-0 text-sm">
                <h2
                  id="account-suspension-title"
                  className="font-bold text-danger"
                >
                  {tr("Your account is suspended")}
                </h2>
                <p className="mt-1 text-ink">
                  {tr(
                    "New bids, purchases, listing changes, and messages are paused. You can still manage existing transactions and view your history.",
                  )}
                </p>
                <dl className="mt-2 text-ink">
                  <dt className="font-semibold">{tr("Reason")}</dt>
                  <dd className="whitespace-pre-wrap break-words">
                    {user.suspension.reason}
                  </dd>
                </dl>
              </div>
            </div>
            <Link
              to={role === "seller" ? "/seller" : "/profile"}
              className={cx(btn.ghost, btn.sm)}
            >
              {tr("View transactions")}
            </Link>
          </section>
        </div>
      )}
      <Outlet />
      <footer className="mt-16 border-t border-line bg-white">
        <div className="mx-auto max-w-[1360px] px-4 py-10 text-[13px] leading-relaxed text-slate2 sm:px-8">
          <p className="font-bold text-ink">
            {tr(
              "Ebidcar — decision support for used-car buyers and sellers in Malaysia",
            )}
          </p>
          <p className="mt-2 max-w-3xl">
            {tr(
              "Ebidcar helps you discover cars, estimate fair prices and bid transparently. Winning bidders and direct buyers secure a car with a deposit paid within 24 hours. Ebidcar does not handle full payment of the balance, financing, insurance, vehicle inspection or ownership transfer — please arrange these directly with the seller. AI estimates are guidance only. Passenger cars only.",
            )}
          </p>
        </div>
      </footer>
      {tr(
        toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white shadow-2xl pop">
            {tr(toast)}
          </div>
        ),
      )}
    </div>
  )
}
