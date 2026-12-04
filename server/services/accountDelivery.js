import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { HttpError } from "../utils/HttpError.js"

export function createAccountMailer(config, dataDirectory, fetcher = fetch) {
  if (!config) return undefined
  return {
    async send({ email, purpose, token }) {
      const reset = purpose === "passwordReset"
      const route = reset ? "reset-password" : "verify-email"
      const subject = reset
        ? "Reset your Ebidcar password"
        : "Verify your Ebidcar email"
      const action = reset ? "Reset password" : "Verify email"
      const query = new URLSearchParams({ token })
      const link = new URL(`/#/${route}?${query}`, config.appOrigin)
      const expiry =
        "This link expires in 30 minutes and can be used once. If you did not request this, you can ignore this message."
      const text = `${subject}\n\n${link.href}\n\n${expiry}`
      if (config.provider === "outbox") {
        const folder = path.join(dataDirectory, "account-mail-outbox")
        await mkdir(folder, { recursive: true, mode: 0o700 })
        await writeFile(
          path.join(folder, `${randomUUID()}.txt`),
          `To: ${email}\nSubject: ${subject}\n\n${text}\n`,
          { mode: 0o600, flag: "wx" },
        )
        return
      }
      const response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.from,
          to: [email],
          subject,
          text,
          html: `<h1>${subject}</h1><p><a href="${link.href}">${action}</a></p><p>${expiry}</p>`,
          tags: [
            {
              name: "purpose",
              value: reset ? "password_reset" : "email_verification",
            },
          ],
        }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || typeof result?.id !== "string" || !result.id) {
        console.warn(
          `Ebidcar account email was rejected by Resend (HTTP ${response.status}).`,
        )
        if (
          response.status === 403 &&
          config.from.toLowerCase().endsWith("@resend.dev") &&
          /you can only send testing emails to your own email address/i.test(
            result?.message ?? result?.error ?? "",
          )
        )
          throw new HttpError(
            403,
            "Resend test mode can only send emails to the address on the Resend account.",
          )
        throw new Error("Account email delivery failed.")
      }
    },
  }
}

export function createPhoneVerifier(config, fetcher = fetch) {
  if (!config) return undefined
  const endpoint = `https://verify.twilio.com/v2/Services/${config.serviceSid}`
  const authorization =
    "Basic " +
    Buffer.from(`${config.keySid}:${config.keySecret}`).toString("base64")
  const unavailable = () =>
    new HttpError(503, "SMS verification is unavailable. Try again later.")
  const request = async (route, fields) => {
    let response
    try {
      response = await fetcher(`${endpoint}/${route}`, {
        method: "POST",
        headers: { Authorization: authorization },
        body: new URLSearchParams(fields),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      throw unavailable()
    }
    const result = await response.json().catch(() => null)
    if (route === "VerificationCheck" && response.status === 404) return null
    if (response.status === 429)
      throw new HttpError(429, "Too many SMS requests. Try again later.")
    if (!response.ok || !result || result.service_sid !== config.serviceSid)
      throw unavailable()
    return result
  }
  return {
    async start(number) {
      const result = await request("Verifications", {
        To: number,
        Channel: "sms",
      })
      if (
        result.to !== number ||
        result.status !== "pending" ||
        !/^VE[a-f0-9]{32}$/i.test(result.sid)
      )
        throw unavailable()
      return result.sid
    },
    async check({ number, sid }, code) {
      const result = await request("VerificationCheck", {
        VerificationSid: sid,
        Code: code,
      })
      return (
        result?.status === "approved" &&
        result.valid === true &&
        result.sid === sid &&
        result.to === number
      )
    },
  }
}
