import { AccountSecurity } from "../components/AccountSecurity.jsx"
import { SellerAccess } from "../components/SellerAccess.jsx"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"

export default function Account() {
  const { user } = useApp()
  const { t } = useI18n()
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-extrabold">{t("Account security")}</h1>
      <p className="mt-2 font-semibold">{user?.name}</p>
      <p className="text-slate2">{user?.email}</p>
      <AccountSecurity />
      {user?.role !== "admin" && <SellerAccess />}
    </div>
  )
}
