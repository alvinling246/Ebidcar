import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto"
import { promisify } from "node:util"
import { HttpError } from "../utils/HttpError.js"
import { canSell, hasAccountRole } from "../../shared/accounts.js"

const derive = promisify(scrypt)
const TTL = 7 * 86400000
const digest = (token) => createHash("sha256").update(token).digest("hex")
const emailKey = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : ""
export const publicAccount = (account) => ({
  id: account.id,
  name: account.name,
  email: account.email,
  role: account.role,
  createdAt: account.createdAt,
  sellerApproved: canSell(account),
  suspension: account.suspension ?? null,
  sellerProfile: account.sellerProfile
    ? {
        name: account.sellerProfile.name,
        city: account.sellerProfile.city,
        type: account.sellerProfile.type,
        approvedAt: account.sellerProfile.approvedAt,
      }
    : null,
})
export function requireRole(user, ...roles) {
  if (!user) throw new HttpError(401, "Please log in to continue.")
  if (roles.length && !roles.some((role) => hasAccountRole(user, role)))
    throw new HttpError(403, "Your account cannot perform this action.")
  return user
}
export function requireOwner(listing, user) {
  requireRole(user, "seller", "admin")
  if (listing.managedBy !== user.id && user.role !== "admin")
    throw new HttpError(403, "Only the listing owner can make this change.")
}
// Pass the queued state when committing to recheck an account after any
// moderation decision that arrived while this request was being prepared.
export function requireMarketplaceAccess(user, state) {
  requireRole(user)
  const account = state
    ? state.accounts?.find((row) => row.id === user.id)
    : user
  if (!account) throw new HttpError(401, "Please log in again.")
  if (account.suspension)
    throw new HttpError(
      403,
      "Your account is suspended. This action is unavailable.",
    )
  return account
}

function moderationView(state) {
  return {
    users: (state.accounts ?? []).map((account) => ({
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      createdAt: account.createdAt,
      sellerApproved: canSell(account),
      suspension: account.suspension ?? null,
      moderationVersion: account.moderationVersion ?? 0,
    })),
    history: (state.accountModerationHistory ?? []).slice().reverse(),
  }
}
function passwordInput(password) {
  if (
    typeof password !== "string" ||
    [...password].length < 15 ||
    password.length > 128
  )
    throw new HttpError(400, "Use a password between 15 and 128 characters.")
}
async function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  const key = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
  return { salt, hash: key.toString("hex") }
}
async function matches(password, record) {
  if (typeof password !== "string" || password.length > 128) return false
  const result = await passwordHash(
    password,
    record?.salt ?? "00000000000000000000000000000000",
  )
  return (
    timingSafeEqual(
      Buffer.from(result.hash, "hex"),
      Buffer.from(record?.hash ?? "0".repeat(128), "hex"),
    ) && !!record
  )
}

// Shares the marketplace's serialized repository; credentials never enter its public snapshot.
export class AccountService {
  constructor(repository, { now = () => Date.now() } = {}) {
    this.repository = repository
    this.now = now
  }
  async listForAdmin(user) {
    requireRole(user, "admin")
    return moderationView(await this.repository.snapshot())
  }

  async changeStatus(user, id, input) {
    requireRole(user, "admin")
    if (!["suspend", "reinstate"].includes(input?.action))
      throw new HttpError(400, "Choose suspend or reinstate.")
    if (
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 0
    )
      throw new HttpError(400, "A valid account status version is required.")
    const reason = typeof input.reason === "string" ? input.reason.trim() : ""
    if (!reason || reason.length > 500)
      throw new HttpError(
        400,
        "Enter a moderation reason of at most 500 characters.",
      )

    return this.repository.mutate((state) => {
      const reviewer = state.accounts?.find((row) => row.id === user.id)
      requireRole(reviewer, "admin")
      const account = state.accounts.find((row) => row.id === id)
      if (!account) throw new HttpError(404, "Account not found.")
      if (account.role === "admin")
        throw new HttpError(
          403,
          "Administrator accounts cannot be suspended or reinstated.",
        )
      const version = account.moderationVersion ?? 0
      const suspend = input.action === "suspend"
      if (
        version !== input.expectedVersion ||
        Boolean(account.suspension) === suspend
      )
        throw new HttpError(
          409,
          "This account status changed. Refresh and try again.",
        )

      const at = this.now()
      account.suspension = suspend ? { reason, at } : null
      account.moderationVersion = version + 1
      state.accountModerationHistory ??= []
      state.accountModerationHistory.push({
        id: randomUUID(),
        userId: account.id,
        accountName: account.name,
        action: suspend ? "suspended" : "reinstated",
        reason,
        at,
        reviewedBy: { id: reviewer.id, name: reviewer.name },
      })
      return moderationView(state)
    })
  }
  async register(input, { administrator = false } = {}) {
    const email = emailKey(input?.email),
      name = typeof input?.name === "string" ? input.name.trim() : "",
      role = input?.role ?? "buyer"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      throw new HttpError(400, "Enter a valid email address.")
    if (typeof name !== "string" || !name || name.length > 100)
      throw new HttpError(400, "Enter a name of at most 100 characters.")
    if (
      !["buyer", ...(administrator ? ["seller", "admin"] : [])].includes(role)
    )
      throw new HttpError(
        400,
        "Register a normal account first, then apply for a seller profile.",
      )
    passwordInput(input.password)
    const password = await passwordHash(input.password)
    return this.repository.mutate((state) => {
      state.accounts ??= []
      state.sessions ??= []
      if (state.accounts.some((row) => row.email === email))
        throw new HttpError(409, "An account with this email already exists.")
      const account = {
        id: randomUUID(),
        name,
        email,
        role,
        password,
        createdAt: this.now(),
      }
      state.accounts.push(account)
      return publicAccount(account)
    })
  }
  async login(input) {
    const state = await this.repository.snapshot()
    const account = state.accounts?.find(
      (row) => row.email === emailKey(input?.email),
    )
    if (!(await matches(input?.password, account?.password)))
      throw new HttpError(401, "Email or password is incorrect.")
    return this.issue(account.id, account.password.hash)
  }
  async issue(id, expectedHash) {
    const token = randomBytes(32).toString("base64url")
    const result = await this.repository.mutate((state) => {
      const account = state.accounts?.find((row) => row.id === id)
      if (!account || (expectedHash && account.password.hash !== expectedHash))
        throw new HttpError(401, "Please log in again.")
      state.sessions = (state.sessions ?? []).filter(
        (row) => row.expiresAt > this.now(),
      )
      // Bound active sessions per account without ever storing the bearer token.
      const own = state.sessions.filter((row) => row.userId === id)
      if (own.length >= 10)
        state.sessions = state.sessions.filter((row) => row !== own[0])
      state.sessions.push({
        tokenHash: digest(token),
        userId: id,
        expiresAt: this.now() + TTL,
      })
      return publicAccount(account)
    })
    return { user: result, token }
  }
  async resolve(token) {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
      return null
    const state = await this.repository.snapshot()
    const session = state.sessions?.find(
      (row) => row.tokenHash === digest(token) && row.expiresAt > this.now(),
    )
    const account =
      session && state.accounts?.find((row) => row.id === session.userId)
    return account ? publicAccount(account) : null
  }
  async logout(token) {
    if (!token) return
    await this.repository.mutate((state) => {
      state.sessions = (state.sessions ?? []).filter(
        (row) => row.tokenHash !== digest(token),
      )
    })
  }
  async changePassword(user, input) {
    requireRole(user)
    passwordInput(input?.newPassword)
    const account = (await this.repository.snapshot()).accounts.find(
      (row) => row.id === user.id,
    )
    if (!(await matches(input?.currentPassword, account?.password)))
      throw new HttpError(400, "Current password is incorrect.")
    const password = await passwordHash(input.newPassword)
    await this.repository.mutate((state) => {
      const current = state.accounts.find((row) => row.id === user.id)
      if (current.password.hash !== account.password.hash)
        throw new HttpError(409, "Password changed. Please log in again.")
      current.password = password
      state.sessions = (state.sessions ?? []).filter(
        (row) => row.userId !== user.id,
      )
    })
  }
  // Local operator recovery, never exposed through HTTP.
  async resetPassword(email, password) {
    passwordInput(password)
    const next = await passwordHash(password)
    await this.repository.mutate((state) => {
      const account = state.accounts?.find(
        (row) => row.email === emailKey(email),
      )
      if (!account) throw new HttpError(404, "Account not found.")
      account.password = next
      state.sessions = (state.sessions ?? []).filter(
        (row) => row.userId !== account.id,
      )
    })
  }
  async claimLegacy(email) {
    return this.repository.mutate((state) => {
      const account = state.accounts?.find(
        (row) => row.email === emailKey(email) && canSell(row),
      )
      if (!account) throw new HttpError(404, "Seller account not found.")
      const listings = state.listings.filter(
        (row) => row.managedBy === "demo-seller",
      )
      for (const car of listings) {
        car.managedBy = car.seller = account.id
        car.sellerProfile = {
          name: account.sellerProfile?.name ?? account.name,
          approved: !!account.sellerProfile?.approvedAt,
          verified: false,
          since: new Date(account.createdAt).getFullYear(),
          sold: 0,
          rating: 0,
          city: car.location,
        }
        for (const photo of state.photos.filter(
          (row) => car.photos.includes(row.url) && !row.ownerId,
        ))
          photo.ownerId = account.id
      }
      return listings.length
    })
  }
}
