import { randomUUID } from "node:crypto"
import { mkdir, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"
import { HttpError } from "../utils/HttpError.js"
import { canBuy, canSell } from "../../shared/accounts.js"
import { checkMessage } from "../../shared/chat.js"
import { INSPECTION_WINDOW } from "../../shared/auctions.js"

const conflict = (message) => {
  throw new HttpError(409, message)
}
const fileTypes = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
}

export function recordDepositPayment(listing, room, order, now, method) {
  Object.assign(order, {
    status: "paid",
    method,
    paidAt: now,
    payError: false,
    step: 4,
    inspection: { deadlineAt: now + INSPECTION_WINDOW, acceptedAt: null },
  })
  listing.status = room.status = "reserved"
}

export function recordDepositRefund(listing, room, order, now, reason) {
  const sandbox = Boolean(order.payment?.intentId)
  order.refund = {
    at: now,
    amount: order.deposit,
    reason,
    seller: sandbox ? order.payment.seller : listing.managedBy,
    vehicle: sandbox
      ? order.payment.vehicle
      : `${listing.year} ${listing.brand} ${listing.model} ${listing.variant}`,
    ...(sandbox ? { provider: "stripe-sandbox" } : {}),
  }
  if (reason === "payment_after_deadline") return
  order.status = "refunded"
  listing.status = room.status = "ended"
  room.ended = true
  room.result = "deposit_refunded"
  delete room.saleAmount
  room.highBidder = null
}

export function refundDeposit(listing, room, order, now, reason) {
  if (order.payment?.intentId) {
    order.payment.refund ??= { reason, retryAt: now }
    return
  }
  recordDepositRefund(listing, room, order, now, reason)
}

export function orderView(order, user) {
  const { payment, ...view } = order
  if (payment) {
    view.paymentProvider = "stripe-sandbox"
    if (payment.refund && !order.refund)
      view.refundStatus = payment.refund.status ?? "pending"
  }
  if (order.dispute && user.role !== "admin" && order.buyer !== user.id) {
    const { evidence, description, ...dispute } = order.dispute
    view.dispute = dispute
  }
  return view
}

function updateAppointment(order, input, side, now) {
  const inspection = order.inspection
  if (
    !inspection ||
    inspection.acceptedAt != null ||
    order.step < 4 ||
    order.step >= 6 ||
    now >= inspection.deadlineAt
  )
    conflict("Appointment booking is closed for this transaction.")

  const appointment = inspection.appointment ?? {
    version: 0,
    confirmed: null,
    proposal: null,
  }
  if (input.expectedVersion !== appointment.version)
    conflict(
      "The appointment changed. Review the latest details and try again.",
    )

  const accepting = input.action === "accept-appointment"
  const proposal = appointment.proposal
  if (accepting) {
    if (!proposal) conflict("There is no inspection appointment to accept.")
    if (proposal.proposedBy === side)
      throw new HttpError(
        403,
        "Only the other participant can accept this proposal.",
      )
  }
  const startsAt = accepting ? proposal.startsAt : input.startsAt
  if (
    !Number.isSafeInteger(startsAt) ||
    startsAt <= now ||
    startsAt >= inspection.deadlineAt
  )
    throw new HttpError(
      400,
      "Choose an appointment time in the future and before the inspection deadline.",
    )

  if (accepting) {
    appointment.confirmed = { ...proposal, confirmedAt: now }
    appointment.proposal = null
  } else {
    const location =
      typeof input.location === "string" ? input.location.trim() : ""
    if (!location || location.length > 200)
      throw new HttpError(
        400,
        "Enter a meeting location of at most 200 characters.",
      )
    if (
      checkMessage(location, order.buyerConsent && order.sellerConsent)
        .level === "block"
    )
      throw new HttpError(
        400,
        "Enter a meeting address without links or contact details.",
      )
    appointment.proposal = {
      startsAt,
      location,
      proposedBy: side,
      proposedAt: now,
    }
  }
  appointment.version++
  inspection.appointment = appointment
}

export function inspectionAction(listing, room, order, input, user, now) {
  if (!order || order.id !== input?.orderId)
    conflict("This reservation changed. Reload the transaction and try again.")
  const buyer = canBuy(user) && order.buyer === user.id
  const seller = canSell(user) && listing.managedBy === user.id
  const review = input.action === "review"
  const booking = ["propose-appointment", "accept-appointment"].includes(
    input.action,
  )
  if (
    review
      ? user.role !== "admin"
      : !buyer && !(seller && (booking || input.action === "confirm"))
  )
    throw new HttpError(403, "Your account cannot perform this action.")
  const open = order.dispute?.status === "open"
  if (order.status !== "paid" || order.sample || order.step >= 7)
    conflict("This transaction is no longer open for inspection or handover.")
  if (order.payment?.refund)
    conflict("A sandbox refund has already been requested.")
  if (open && !review)
    conflict("This transaction is paused for inspection review.")
  if (booking) {
    updateAppointment(order, input, buyer ? "buyer" : "seller", now)
    return
  }

  switch (input.action) {
    case "cancel":
      if (
        !order.inspection ||
        order.inspection.acceptedAt != null ||
        now >= order.inspection.deadlineAt ||
        order.step >= 6
      )
        conflict("The inspection cancellation window has closed.")
      refundDeposit(listing, room, order, now, "buyer_cancelled")
      break
    case "continue":
      if (order.step < 4 || order.step >= 6)
        conflict(
          "This transaction is no longer open for inspection or handover.",
        )
      if (order.inspection) order.inspection.acceptedAt = now
      order.step = 6
      break
    case "report":
      if (order.dispute)
        conflict(
          "An inspection dispute has already been recorded for this transaction.",
        )
      order.dispute = {
        status: "open",
        description: input.description,
        evidence: input.evidence,
        openedAt: now,
      }
      delete order.handover
      break
    case "review":
      if (!open) conflict("This dispute has already been reviewed.")
      Object.assign(order.dispute, {
        status: input.decision,
        reason: input.reason,
        resolvedAt: now,
        reviewedBy: { id: user.id, name: user.name },
      })
      if (input.decision === "upheld") {
        refundDeposit(listing, room, order, now, "inspection_problem")
      } else if (order.inspection && order.inspection.acceptedAt == null) {
        order.inspection.deadlineAt += now - order.dispute.openedAt
      }
      break
    case "confirm": {
      if (order.step !== 6)
        conflict("The buyer must accept the inspection before handover.")
      const handover = (order.handover ??= {})
      handover[buyer ? "buyerAt" : "sellerAt"] ??= now
      if (handover.buyerAt != null && handover.sellerAt != null) {
        order.step = 7
        listing.status = room.status = "sold"
      }
      break
    }
    default:
      throw new HttpError(400, "Choose a valid inspection action.")
  }
}

export function inspectionText(value) {
  const text = typeof value === "string" ? value.trim() : ""
  if (!text || text.length > 2000)
    throw new HttpError(
      400,
      "Enter an explanation of at most 2,000 characters.",
    )
  return text
}

export async function withInspectionEvidence(directory, files, commit) {
  if (!files?.length)
    throw new HttpError(400, "Attach an inspection photo or report.")
  const written = []
  try {
    await mkdir(directory, { recursive: true })
    const evidence = []
    for (const file of files) {
      const id = randomUUID()
      let data, type
      if (
        file.mimetype === "application/pdf" &&
        /^%PDF-[12]\.[0-9]/.test(file.buffer.subarray(0, 8).toString("ascii"))
      ) {
        data = file.buffer
        type = "pdf"
      } else if (Object.hasOwn(fileTypes, file.mimetype)) {
        try {
          const image = sharp(file.buffer, { limitInputPixels: 25000000 })
          const metadata = await image.metadata()
          if (
            metadata.format !== fileTypes[file.mimetype] ||
            (metadata.pages ?? 1) > 1
          )
            throw new Error("Unsupported photo")
          data = await image
            .rotate()
            .resize({
              width: 1920,
              height: 1440,
              fit: "inside",
              withoutEnlargement: true,
            })
            .webp()
            .toBuffer()
          type = "webp"
        } catch {
          throw new HttpError(415, "Attach JPEG, PNG, WebP or PDF evidence.")
        }
      } else {
        throw new HttpError(415, "Attach JPEG, PNG, WebP or PDF evidence.")
      }
      const target = path.join(directory, `${id}.${type}`)
      await writeFile(target, data, { flag: "wx" })
      written.push(target)
      evidence.push({ id, type })
    }
    return await commit(evidence)
  } catch (error) {
    await Promise.allSettled(written.map((file) => unlink(file)))
    throw error
  }
}
