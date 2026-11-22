import { randomUUID } from "node:crypto"
import { HttpError } from "../utils/HttpError.js"
import { requireMarketplaceAccess, requireRole } from "./accounts.js"
import { canSell } from "../../shared/accounts.js"

function field(value, label, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new HttpError(
      400,
      `${label} is required and must be at most ${max} characters.`,
    )
  return value.trim()
}
const latestFor = (state, userId) =>
  (state.sellerApplications ?? []).findLast((row) => row.userId === userId)

export class SellerApplicationService {
  constructor(
    repository,
    { now = () => Date.now(), onChange = () => {} } = {},
  ) {
    this.repository = repository
    this.now = now
    this.onChange = onChange
  }
  async mine(user) {
    requireRole(user, "buyer")
    return latestFor(await this.repository.snapshot(), user.id) ?? null
  }
  async list(user) {
    requireRole(user, "admin")
    const state = await this.repository.snapshot()
    return (state.sellerApplications ?? [])
      .map((row) => {
        const account = state.accounts.find((item) => item.id === row.userId)
        return {
          ...row,
          applicant: { name: account?.name ?? "", email: account?.email ?? "" },
        }
      })
      .reverse()
  }
  async submit(user, input) {
    requireRole(user, "buyer")
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new HttpError(400, "Provide your seller application details.")
    const name = field(input.name, "Seller display name", 100)
    const city = field(input.city, "Seller location", 150)
    const phone = field(input.phone, "Contact phone", 30)
    if (
      !/^\+?60[\d\s()-]{8,20}$/.test(phone) ||
      phone.replace(/\D/g, "").length < 10 ||
      phone.replace(/\D/g, "").length > 12
    )
      throw new HttpError(
        400,
        "Enter a Malaysian phone number starting with 60 or +60.",
      )
    if (!["individual", "dealer"].includes(input.type))
      throw new HttpError(400, "Choose individual owner or dealer.")
    const description = field(input.description, "Application details", 1500)
    if (input.confirmed !== true)
      throw new HttpError(
        400,
        "Confirm that your seller information is accurate.",
      )
    const application = await this.repository.mutate((state) => {
      const account = requireMarketplaceAccess(user, state)
      if (canSell(account))
        throw new HttpError(409, "Your seller profile is already approved.")
      if (latestFor(state, user.id)?.status === "pending")
        throw new HttpError(
          409,
          "You already have a seller application awaiting review.",
        )
      state.sellerApplications ??= []
      const row = {
        id: randomUUID(),
        userId: user.id,
        name,
        city,
        phone,
        type: input.type,
        description,
        confirmed: true,
        submittedAt: this.now(),
        status: "pending",
        reviewedAt: null,
        reviewedBy: null,
        reason: "",
      }
      state.sellerApplications.push(row)
      return row
    })
    this.onChange()
    return application
  }
  async review(user, id, input) {
    requireRole(user, "admin")
    if (!["approved", "rejected"].includes(input?.decision))
      throw new HttpError(400, "Choose approve or reject.")
    const reason =
      input.decision === "rejected"
        ? field(input.reason, "Rejection reason", 1000)
        : ""
    const application = await this.repository.mutate((state) => {
      const row = state.sellerApplications?.find((item) => item.id === id)
      if (!row) throw new HttpError(404, "Seller application not found.")
      if (row.status !== "pending" || latestFor(state, row.userId)?.id !== id)
        throw new HttpError(
          409,
          "This application has already been reviewed. Refresh the queue.",
        )
      const account = state.accounts.find((item) => item.id === row.userId)
      if (!account || canSell(account))
        throw new HttpError(
          409,
          "This account cannot be reviewed for seller access.",
        )
      Object.assign(row, {
        status: input.decision,
        reason,
        reviewedAt: this.now(),
        reviewedBy: { id: user.id, name: user.name },
      })
      if (row.status === "approved") {
        account.sellerApproved = true
        account.sellerProfile = {
          name: row.name,
          city: row.city,
          type: row.type,
          approvedAt: row.reviewedAt,
        }
      }
      return row
    })
    this.onChange()
    return application
  }
}
