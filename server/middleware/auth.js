import { HttpError } from "../utils/HttpError.js"

export const SESSION_COOKIE = "ebidcar_session"
export function sessionCookie(token, secure = false) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${
    token ? 7 * 86400 : 0
  }${secure ? "; Secure" : ""}`
}
export function authenticate(accounts) {
  return async (req, res, next) => {
    req.sessionToken = req.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1)
    req.user = await accounts.resolve(req.sessionToken)
    res.set("Cache-Control", "no-store")
    next()
  }
}
// A custom header requires a cross-origin preflight. This API never enables CORS.
export function sameOriginMutation(req, _res, next) {
  if (
    req.get("X-Ebidcar-Request") !== "1" ||
    req.get("Sec-Fetch-Site") === "cross-site"
  )
    throw new HttpError(
      403,
      "The request could not be verified. Reload the page and try again.",
    )
  next()
}
export function authRateLimit({ now = () => Date.now() } = {}) {
  const attempts = new Map()
  return (req, res, next) => {
    const time = now(),
      key = req.ip
    for (const [id, row] of attempts) if (row.until <= time) attempts.delete(id)
    const row = attempts.get(key) ?? { count: 0, until: time + 15 * 60000 }
    if (++row.count > 30) {
      res.set("Retry-After", String(Math.ceil((row.until - time) / 1000)))
      throw new HttpError(429, "Too many attempts. Try again in 15 minutes.")
    }
    if (attempts.size >= 10000 && !attempts.has(key))
      throw new HttpError(429, "Too many attempts. Try again later.")
    attempts.set(key, row)
    next()
  }
}
