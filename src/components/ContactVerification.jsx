import { useEffect, useState } from "react"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import {
  getContactOptions,
  requestEmailVerification,
  requestPhoneCode,
  verifyPhoneCode,
} from "../services/api.js"
import { btn, Card, cx } from "./primitives.jsx"

const inputStyle = "mt-1.5 h-11 w-full rounded-xl border border-line px-3"

function EmailVerification({ available, user }) {
  const { t } = useI18n()
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true)
    setFeedback(null)
    try {
      await requestEmailVerification()
      setFeedback({ text: "Check your email for the verification link." })
    } catch (failure) {
      setFeedback({ text: failure.message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const verified = user.emailVerifiedAt != null
  return (
    <section className="mt-4">
      <h3 className="font-semibold">{t("Email")}</h3>
      <p className="mt-1 break-all text-sm text-slate2">{user.email}</p>
      {verified ? (
        <p className="mt-1 text-sm font-semibold text-fair">
          {t("Email verified")}
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate2">
            {t(
              available
                ? "Verify your email to enable password recovery."
                : "Email delivery is unavailable. Try again later.",
            )}
          </p>
          {available && (
            <button
              type="button"
              onClick={send}
              disabled={busy}
              className={cx(btn.ghost, btn.sm, "mt-3")}
            >
              {t(busy ? "Please wait…" : "Send verification link")}
            </button>
          )}
        </>
      )}
      {feedback && (
        <p
          className={cx(
            "mt-2 text-sm",
            feedback.error ? "text-danger" : "text-fair",
          )}
          role={feedback.error ? "alert" : "status"}
        >
          {t(feedback.text)}
        </p>
      )}
    </section>
  )
}

function PhoneVerification({ available, initialPending, user }) {
  const { t } = useI18n()
  const { refreshAccount } = useApp()
  const [pending, setPending] = useState(initialPending)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function send(event) {
    event.preventDefault()
    const number = new FormData(event.currentTarget).get("number")
    setBusy(true)
    setError("")
    try {
      setPending(await requestPhoneCode(number))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  async function confirm(event) {
    event.preventDefault()
    const code = new FormData(event.currentTarget).get("code")
    setBusy(true)
    setError("")
    try {
      await verifyPhoneCode({ id: pending.id, code })
      setPending(null)
      await refreshAccount().catch(() => {})
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5 border-t border-line pt-5">
      <h3 className="font-semibold">{t("Mobile phone")}</h3>
      {user.verifiedPhone && (
        <p className="mt-1 text-sm font-semibold text-fair">
          {t(`Verified phone: ${user.verifiedPhone.number}`)}
        </p>
      )}
      {!available || user.emailVerifiedAt == null ? (
        <p className="mt-1 text-sm text-slate2">
          {t(
            available
              ? "Verify your email before requesting an SMS code."
              : "SMS verification is unavailable. Try again later.",
          )}
        </p>
      ) : (
        <>
          <form onSubmit={send} className="mt-3">
            <label className="block text-sm font-semibold">
              {t(
                user.verifiedPhone
                  ? "New mobile number"
                  : "Malaysian mobile number",
              )}
              <input
                name="number"
                type="tel"
                autoComplete="tel"
                maxLength={32}
                required
                defaultValue={pending?.number}
                className={inputStyle}
              />
            </label>
            <button disabled={busy} className={cx(btn.ghost, btn.sm, "mt-3")}>
              {t(busy ? "Please wait…" : "Send SMS code")}
            </button>
          </form>
          {pending && (
            <form key={pending.id} onSubmit={confirm} className="mt-4">
              <p className="mb-2 text-sm text-slate2" role="status">
                {t(`Enter the code sent to ${pending.number}.`)}
              </p>
              <label className="block text-sm font-semibold">
                {t("SMS code")}
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{4,10}"
                  maxLength={10}
                  required
                  className={inputStyle}
                />
              </label>
              <button
                disabled={busy}
                className={cx(btn.primary, btn.sm, "mt-3")}
              >
                {t(busy ? "Please wait…" : "Verify phone")}
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {t(error)}
        </p>
      )}
    </section>
  )
}

export function ContactVerification() {
  const { user } = useApp()
  const { t } = useI18n()
  const [options, setOptions] = useState(null)
  const [error, setError] = useState("")
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    getContactOptions({ signal: controller.signal })
      .then(setOptions)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [userId])
  if (!user) return null
  return (
    <Card className="mt-6 max-w-xl">
      <h2 className="text-xl font-bold">{t("Contact verification")}</h2>
      {options ? (
        <>
          <EmailVerification available={options.email} user={user} />
          <PhoneVerification
            available={options.sms}
            initialPending={options.pendingPhone}
            user={user}
          />
        </>
      ) : (
        <p className="mt-2 text-sm text-slate2" role="status">
          {t(error || "Loading your account…")}
        </p>
      )}
    </Card>
  )
}
