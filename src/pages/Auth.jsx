import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import {
  canSell,
  isPasswordLengthValid,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_LENGTH_MESSAGE,
} from "../../shared/accounts.js"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { BrandLogo } from "../components/BrandLogo.jsx"
import { btn, cx } from "../components/primitives.jsx"
import { img } from "../data/demo.js"

export default function Auth() {
  const { t: tr } = useI18n()
  const [sp, setSp] = useSearchParams()
  const mode = sp.get("mode") === "register" ? "register" : "login"
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const { login } = useApp()
  const nav = useNavigate()
  const register = mode === "register"
  useEffect(() => {
    setError("")
    setPassword("")
  }, [register])
  const inp =
    "mt-1.5 h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px]"
  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (register && !isPasswordLengthValid(password)) {
      setError(PASSWORD_LENGTH_MESSAGE)
      return
    }
    setBusy(true)
    setError("")
    try {
      const user = await login(
        { email, password, ...(register ? { name } : {}) },
        register,
      )
      const destination = sp.get("from")
      nav(
        destination?.startsWith("/") &&
          !destination.startsWith("//") &&
          !destination.startsWith("/auth")
          ? destination.startsWith("/seller") && !canSell(user)
            ? "/seller/apply"
            : destination
          : user.role === "seller"
            ? "/seller"
            : user.role === "admin"
              ? "/admin"
              : "/browse",
        { replace: true },
      )
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid min-h-[calc(100vh-64px)] lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <img
          src={img("c", 1000, 1100)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy/90 to-navy/20" />
        <p className="absolute bottom-12 left-12 right-12 text-3xl font-extrabold leading-tight text-white">
          {tr("Know the fair price.")}
          <br />
          {tr("Bid with confidence.")}
        </p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <form onSubmit={submit} className="w-full max-w-md" aria-busy={busy}>
          <BrandLogo className="w-44" />
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">
            {tr(register ? "Create your account" : "Welcome back")}
          </h1>
          <p className="mt-1.5 text-slate2">
            {tr(
              register
                ? "Register once to buy and bid. Apply for a seller profile after login."
                : "Log in with your registered email and password.",
            )}
          </p>
          <div className="mt-6 space-y-4">
            {register && (
              <label className="block text-sm font-semibold">
                {tr("Full name")}
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={inp}
                />
              </label>
            )}
            <label className="block text-sm font-semibold">
              {tr("Email")}
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inp}
              />
            </label>
            <label className="block text-sm font-semibold">
              {tr("Password")}
              <input
                name="password"
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={register ? MIN_PASSWORD_LENGTH : undefined}
                maxLength={MAX_PASSWORD_LENGTH}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={inp}
              />
            </label>
            {register && (
              <div className="space-y-1 text-xs text-slate2">
                <p>{tr(PASSWORD_LENGTH_MESSAGE)}</p>
                <p>{tr("Verify your email to enable password recovery.")}</p>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {tr(error)}
            </p>
          )}
          <button
            disabled={busy}
            className={cx(
              btn.primary,
              "mt-6 w-full !py-3.5 disabled:opacity-60",
            )}
          >
            {tr(busy ? "Please wait…" : register ? "Create account" : "Log in")}
          </button>
          {!register && (
            <div className="mt-4 text-center text-sm">
              <Link
                to="/forgot-password"
                className="font-semibold text-navy hover:underline"
              >
                {tr("Forgot password?")}
              </Link>
              {sp.get("reset") === "1" && (
                <p className="mt-2 text-fair" role="status">
                  {tr("Password reset. Log in with your new password.")}
                </p>
              )}
            </div>
          )}
          <p className="mt-5 text-center text-sm text-slate2">
            {tr(register ? "Already registered?" : "New to Ebidcar?")}{" "}
            <button
              disabled={busy}
              type="button"
              className="font-semibold text-navy hover:underline"
              onClick={() => {
                const next = new URLSearchParams(sp)
                if (register) next.delete("mode")
                else next.set("mode", "register")
                next.delete("role")
                setSp(next)
                setError("")
                setPassword("")
              }}
            >
              {tr(register ? "Log in" : "Create account")}
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
