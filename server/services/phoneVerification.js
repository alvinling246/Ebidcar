import { randomUUID } from "node:crypto"
import { requireRole } from "./accounts.js"
import { HttpError } from "../utils/HttpError.js"

const SMS_WINDOW = 10 * 60000
const SMS_COOLDOWN = 60000
const SMS_QUOTA_WINDOW = 86400000
const SMS_SEND_LIMIT = 5
const SMS_CHECK_LIMIT = 5

function mobileNumber(input) {
  const digits =
    typeof input === "string" && input.length <= 32
      ? input.trim().replace(/[ ()-]/g, "")
      : ""
  const number = digits.startsWith("01")
    ? "+6" + digits
    : digits.startsWith("60")
      ? "+" + digits
      : digits
  if (!/^\+601[0-9]{8,9}$/.test(number))
    throw new HttpError(
      400,
      "Enter a Malaysian mobile number, such as 0123456789.",
    )
  return number
}

function invalidChallenge() {
  return new HttpError(
    400,
    "This SMS code is invalid or expired. Request a new code.",
  )
}

function accountFor(state, user) {
  return requireRole(state.accounts?.find((account) => account.id === user.id))
}

export class PhoneVerificationService {
  constructor(repository, { verifier, now = () => Date.now() } = {}) {
    this.repository = repository
    this.verifier = verifier
    this.now = now
  }
  requireProvider() {
    if (!this.verifier)
      throw new HttpError(
        503,
        "SMS verification is unavailable. Try again later.",
      )
  }
  async pending(user) {
    requireRole(user)
    const account = accountFor(await this.repository.snapshot(), user)
    const challenge = account.phoneVerification
    return challenge?.sid &&
      challenge.expiresAt > this.now() &&
      challenge.attempts < SMS_CHECK_LIMIT
      ? { id: challenge.id, number: challenge.number }
      : null
  }
  async send(user, value) {
    requireRole(user)
    this.requireProvider()
    const number = mobileNumber(value)
    const id = randomUUID()
    await this.repository.mutate((state) => {
      const account = accountFor(state, user)
      if (account.emailVerifiedAt == null)
        throw new HttpError(
          403,
          "Verify your email before requesting an SMS code.",
        )
      if (account.verifiedPhone?.number === number)
        throw new HttpError(409, "This phone number is already verified.")
      const now = this.now()
      const previous = account.smsQuota
      if (previous?.lastSentAt > now - SMS_COOLDOWN)
        throw new HttpError(
          429,
          "Wait one minute before requesting another SMS code.",
        )
      const recent = previous?.startedAt > now - SMS_QUOTA_WINDOW
      const count = recent ? previous.count : 0
      if (count >= SMS_SEND_LIMIT)
        throw new HttpError(429, "Too many SMS requests. Try again later.")
      account.smsQuota = {
        startedAt: recent ? previous.startedAt : now,
        lastSentAt: now,
        count: count + 1,
      }
      account.phoneVerification = {
        id,
        number,
        expiresAt: now + SMS_WINDOW,
        attempts: 0,
      }
    })
    const sid = await this.verifier.start(number)
    await this.repository.mutate((state) => {
      const challenge = accountFor(state, user).phoneVerification
      if (challenge?.id !== id || challenge.expiresAt <= this.now())
        throw invalidChallenge()
      challenge.sid = sid
    })
    return { id, number }
  }
  async confirm(user, input) {
    requireRole(user)
    this.requireProvider()
    if (typeof input?.code !== "string" || !/^\d{4,10}$/.test(input.code))
      throw new HttpError(400, "Enter the code from your SMS.")
    const challenge = await this.repository.mutate((state) => {
      const pending = accountFor(state, user).phoneVerification
      if (
        !pending?.sid ||
        pending.id !== input.id ||
        pending.expiresAt <= this.now() ||
        pending.attempts >= SMS_CHECK_LIMIT
      )
        throw invalidChallenge()
      pending.attempts++
      return pending
    })
    if (!(await this.verifier.check(challenge, input.code)))
      throw invalidChallenge()
    await this.repository.mutate((state) => {
      const account = accountFor(state, user)
      const now = this.now()
      if (
        account.phoneVerification?.id !== challenge.id ||
        challenge.expiresAt <= now
      )
        throw invalidChallenge()
      account.verifiedPhone = { number: challenge.number, verifiedAt: now }
      delete account.phoneVerification
    })
  }
}
