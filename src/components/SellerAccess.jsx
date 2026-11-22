import { Link } from "react-router"
import { canSell } from "../../shared/accounts.js"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { btn } from "./primitives.jsx"

export function SellerAccess() {
  const { user } = useApp()
  const { t } = useI18n()
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-5">
      <div>
        <h2 className="font-bold">
          {t(
            canSell(user)
              ? "Your seller access is active"
              : "Want to sell a car?",
          )}
        </h2>
        <p className="mt-1 text-sm text-slate2">
          {t(
            canSell(user)
              ? "You can list cars in the seller workspace and continue buying with this account."
              : "Apply for a seller profile using this account. Admin approval is required before listing cars.",
          )}
        </p>
      </div>
      <Link
        to={canSell(user) ? "/seller" : "/seller/apply"}
        className={btn.primary}
      >
        {t(canSell(user) ? "Open seller dashboard" : "Become a seller")}
      </Link>
    </div>
  )
}
