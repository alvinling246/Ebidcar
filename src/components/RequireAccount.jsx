import { Navigate, useLocation } from "react-router"
import { Fragment } from "react"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { hasAccountRole } from "../../shared/accounts.js"

export function RequireAccount({ roles, children }) {
  const { role, user, authLoading } = useApp()
  const { t } = useI18n()
  const location = useLocation()
  if (authLoading)
    return (
      <p role="status" className="p-8">
        {t("Loading your account…")}
      </p>
    )
  if (!role)
    return (
      <Navigate
        to={`/auth?from=${encodeURIComponent(location.pathname)}`}
        replace
      />
    )
  if (
    roles &&
    !roles.some((allowed) => hasAccountRole(user ?? { role }, allowed))
  ) {
    if (roles.includes("seller") && role !== "admin")
      return <Navigate to="/seller/apply" replace />
    return (
      <p role="alert" className="p-8">
        {t("Your account cannot access this page.")}
      </p>
    )
  }
  return <Fragment key={user?.id ?? role}>{children}</Fragment>
}

export const protectedPage = (Component, roles) =>
  function ProtectedPage() {
    return (
      <RequireAccount roles={roles}>
        <Component />
      </RequireAccount>
    )
  }
