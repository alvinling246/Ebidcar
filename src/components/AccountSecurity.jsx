import { useState } from "react"
import { useNavigate } from "react-router"
import {
  isPasswordLengthValid,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_LENGTH_MESSAGE,
} from "../../shared/accounts.js"
import { changePassword } from "../services/api.js"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { btn } from "./primitives.jsx"

export function AccountSecurity() {
  const { t } = useI18n()
  const { logout } = useApp()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const submit = async (event) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const newPassword = fields.get("newPassword")
    if (!isPasswordLengthValid(newPassword)) {
      setError(PASSWORD_LENGTH_MESSAGE)
      return
    }
    if (newPassword !== fields.get("confirmPassword")) {
      setError("Passwords do not match.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await changePassword(Object.fromEntries(fields))
      await logout()
      nav("/auth", { replace: true })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-8 max-w-xl rounded-2xl border border-line bg-white p-6"
    >
      <h2 className="text-xl font-bold">{t("Account security")}</h2>
      <p className="mt-2 text-sm text-slate2">
        {t(
          "Changing your password signs out every session. Log in again with your new password.",
        )}
      </p>
      {[
        ["currentPassword", "Current password", "current-password"],
        ["newPassword", "New password", "new-password"],
        ["confirmPassword", "Confirm new password", "new-password"],
      ].map(([name, label, autoComplete]) => (
        <label key={name} className="mt-4 block text-sm font-semibold">
          {t(label)}
          <input
            type="password"
            name={name}
            autoComplete={autoComplete}
            required
            minLength={
              name === "currentPassword" ? undefined : MIN_PASSWORD_LENGTH
            }
            maxLength={MAX_PASSWORD_LENGTH}
            className="mt-1.5 h-11 w-full rounded-xl border border-line px-3"
          />
        </label>
      ))}
      <p className="mt-2 text-xs text-slate2">{t(PASSWORD_LENGTH_MESSAGE)}</p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t(error)}
        </p>
      )}
      <button disabled={busy} className={`${btn.primary} mt-5`}>
        {t(busy ? "Please wait…" : "Change password")}
      </button>
    </form>
  )
}
