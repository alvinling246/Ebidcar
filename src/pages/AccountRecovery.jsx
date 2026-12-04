import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import {
  isPasswordLengthValid,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_LENGTH_MESSAGE,
} from "../../shared/accounts.js"
import { BrandLogo } from "../components/BrandLogo.jsx"
import { Card, btn, cx } from "../components/primitives.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useApp } from "../hooks/useApp.js"
import {
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from "../services/api.js"

const inputStyle = "mt-1.5 h-11 w-full rounded-xl border border-line px-3"
const linkError = "This email link is invalid or expired. Request a new one."

function RecoveryCard({ title, description, children }) {
  const { t } = useI18n()
  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <Card>
        <BrandLogo className="w-36" />
        <h1 className="mt-5 text-2xl font-extrabold">{t(title)}</h1>
        <p className="mt-2 text-sm text-slate2">{t(description)}</p>
        {children}
      </Card>
    </main>
  )
}

function RequestError({ error }) {
  const { t } = useI18n()
  return (
    error && (
      <p className="mt-4 text-sm text-danger" role="alert">
        {t(error)}
      </p>
    )
  )
}

export function ForgotPassword() {
  const { t } = useI18n()
  const [email, setEmail] = useState("")
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecoveryCard
      title="Forgot your password?"
      description="Enter the address you verified on your Ebidcar account."
    >
      {sent ? (
        <div className="mt-5 space-y-3">
          <div
            className="space-y-2 rounded-xl bg-navy-50 p-3 text-sm"
            role="status"
          >
            <p>
              {t(
                "If the address belongs to a verified account, you will receive a password reset link.",
              )}
            </p>
            <p>
              {t(
                "Check your inbox and spam folder. Wait a minute before requesting another link.",
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="text-sm font-semibold text-navy hover:underline"
          >
            {t("Request a new reset link")}
          </button>
        </div>
      ) : (
        <form className="mt-5" aria-busy={busy} onSubmit={submit}>
          <label className="block text-sm font-semibold">
            {t("Email")}
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className={inputStyle}
            />
          </label>
          <RequestError error={error} />
          <button disabled={busy} className={cx(btn.primary, "mt-4 w-full")}>
            {t(busy ? "Please wait…" : "Send reset link")}
          </button>
        </form>
      )}
      <Link
        to="/auth"
        className="mt-4 inline-block text-sm font-semibold text-navy hover:underline"
      >
        {t("Back to login")}
      </Link>
    </RecoveryCard>
  )
}

export function ResetPassword() {
  const { t } = useI18n()
  const [search] = useSearchParams()
  const token = search.get("token")
  const nav = useNavigate()
  const { refreshAccount } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const newPassword = fields.get("password")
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
      await resetPassword({ token, newPassword })
      nav("/auth?reset=1", { replace: true })
      await refreshAccount().catch(() => {})
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecoveryCard
      title="Reset your password"
      description={PASSWORD_LENGTH_MESSAGE}
    >
      {!token ? (
        <RequestError error={linkError} />
      ) : (
        <form onSubmit={submit} aria-busy={busy} className="mt-5 space-y-4">
          {[
            ["password", "New password"],
            ["confirmPassword", "Confirm new password"],
          ].map(([name, label]) => (
            <label key={name} className="block text-sm font-semibold">
              {t(label)}
              <input
                name={name}
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                required
                className={inputStyle}
              />
            </label>
          ))}
          <RequestError error={error} />
          <button disabled={busy} className={cx(btn.primary, "w-full")}>
            {t(busy ? "Please wait…" : "Save new password")}
          </button>
        </form>
      )}
      <Link
        to="/forgot-password"
        replace
        className="mt-4 inline-block text-sm font-semibold text-navy hover:underline"
      >
        {t("Request a new reset link")}
      </Link>
    </RecoveryCard>
  )
}

export function VerifyEmail() {
  const { t } = useI18n()
  const { user, authLoading, refreshAccount } = useApp()
  const [search] = useSearchParams()
  const token = search.get("token")
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function confirm() {
    setBusy(true)
    setError("")
    try {
      await verifyEmail(token)
      await refreshAccount().catch(() => {})
      nav("/account", { replace: true })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecoveryCard
      title="Verify your email"
      description="Log in to the account that requested this link, then confirm your email."
    >
      {!token ? (
        <RequestError error={linkError} />
      ) : authLoading ? (
        <p className="mt-4 text-sm text-slate2" role="status">
          {t("Loading your account…")}
        </p>
      ) : user ? (
        <div className="mt-5">
          <p className="mb-3 break-all font-semibold">{user.email}</p>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className={btn.primary}
          >
            {t(busy ? "Please wait…" : "Confirm email verification")}
          </button>
          <RequestError error={error} />
        </div>
      ) : (
        <Link
          to={`/auth?from=${encodeURIComponent(`/verify-email?token=${encodeURIComponent(token)}`)}`}
          replace
          className={cx(btn.primary, "mt-5")}
        >
          {t("Log in")}
        </Link>
      )}
      {user && (
        <Link
          to="/account"
          replace
          className="mt-4 block text-sm font-semibold text-navy hover:underline"
        >
          {t("Account settings")}
        </Link>
      )}
    </RecoveryCard>
  )
}
