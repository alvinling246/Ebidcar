import { useState } from "react"
import { CalendarDays, MapPin } from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Card, btn } from "./primitives.jsx"
import { fmtEnd } from "./trust.jsx"

const minute = 60 * 1000
const malaysiaOffset = 8 * 60 * minute
const malaysiaInput = (timestamp) =>
  new Date(timestamp + malaysiaOffset).toISOString().slice(0, 16)

export function InspectionAppointment({ order, as }) {
  const { t, locale } = useI18n()
  const { inspect, now } = useApp()
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const inspection = order.inspection
  if (!inspection || order.status !== "paid" || order.refundStatus) return null

  const { version = 0, confirmed, proposal } = inspection.appointment ?? {}
  const nextMinute = (Math.floor(now / minute) + 1) * minute
  const paused = order.dispute?.status === "open"
  const canBook =
    !paused &&
    inspection.acceptedAt == null &&
    order.step >= 4 &&
    order.step < 6 &&
    now < inspection.deadlineAt
  const canPropose = canBook && nextMinute < inspection.deadlineAt
  const canAccept =
    canBook && proposal?.proposedBy !== as && proposal?.startsAt > now
  const stale = draft && draft.version !== version
  if (!canBook && !confirmed && !paused) return null

  const submit = async (action, fields) => {
    setSaving(true)
    setError("")
    try {
      await inspect(order.carId, order.id, action, fields)
      setDraft(null)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }
  const propose = (event) => {
    event.preventDefault()
    if (!canPropose || stale || saving) return
    const startsAt = Date.parse(`${draft.time}:00+08:00`)
    if (
      !Number.isFinite(startsAt) ||
      startsAt <= now ||
      startsAt >= inspection.deadlineAt
    ) {
      setError(
        "Choose an appointment time in the future and before the inspection deadline.",
      )
      return
    }
    void submit("propose-appointment", {
      expectedVersion: draft.version,
      startsAt,
      location: draft.location,
    })
  }
  return (
    <Card className="mb-6 space-y-4">
      <h2 className="text-lg font-bold">{t("Inspection appointment")}</h2>
      {confirmed && (
        <AppointmentDetails
          title={t("Confirmed appointment")}
          time={fmtEnd(confirmed.startsAt, locale)}
          location={confirmed.location}
          note={
            confirmed.startsAt <= now
              ? t("The scheduled time has passed.")
              : null
          }
        />
      )}
      {paused && (
        <p className="text-sm text-slate2">
          {t("Appointment booking is paused during inspection review.")}
        </p>
      )}
      {canBook && (
        <>
          {proposal ? (
            <AppointmentDetails
              title={t(
                proposal.proposedBy === "buyer"
                  ? "Proposed by the buyer"
                  : "Proposed by the seller",
              )}
              time={fmtEnd(proposal.startsAt, locale)}
              location={proposal.location}
              note={t(
                proposal.startsAt <= now
                  ? "This proposed time has passed."
                  : confirmed
                    ? "The confirmed appointment stays in place until this proposal is accepted."
                    : proposal.proposedBy === as
                      ? "Waiting for the other participant to respond."
                      : "Accept the proposal or suggest a different slot.",
              )}
            />
          ) : (
            !confirmed && (
              <p className="text-sm text-slate2">
                {t(
                  "Choose a viewing time and meeting location before the inspection deadline.",
                )}
              </p>
            )
          )}
          {stale && (
            <p role="status" className="text-sm text-hot">
              {t(
                "The appointment changed. Review the latest details and try again.",
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {canAccept && (
              <button
                type="button"
                className={btn.primary}
                disabled={saving}
                onClick={() =>
                  submit("accept-appointment", { expectedVersion: version })
                }
              >
                {t("Accept appointment")}
              </button>
            )}
            {canPropose && (!draft || stale) && (
              <button
                type="button"
                className={btn.ghost}
                disabled={saving}
                onClick={() => {
                  setError("")
                  setDraft({
                    version,
                    time: "",
                    location: proposal?.location ?? confirmed?.location ?? "",
                  })
                }}
              >
                {t(
                  proposal || confirmed
                    ? "Suggest a different slot"
                    : "Propose an appointment",
                )}
              </button>
            )}
          </div>
          {!canPropose && !canAccept && (
            <p className="text-sm text-slate2">
              {t("No appointment slots remain before the inspection deadline.")}
            </p>
          )}
          {draft && !stale && canPropose && (
            <form
              onSubmit={propose}
              className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2"
            >
              <label className="min-w-0 text-sm font-semibold">
                {t("Date and time (Malaysia time)")}
                <input
                  type="datetime-local"
                  required
                  disabled={saving}
                  min={malaysiaInput(nextMinute)}
                  max={malaysiaInput(inspection.deadlineAt - 1)}
                  value={draft.time}
                  onChange={(event) =>
                    setDraft({ ...draft, time: event.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-line bg-white p-2.5 text-base"
                />
              </label>
              <label className="min-w-0 text-sm font-semibold">
                {t("Meeting location")}
                <input
                  type="text"
                  required
                  maxLength={200}
                  disabled={saving}
                  value={draft.location}
                  onChange={(event) =>
                    setDraft({ ...draft, location: event.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-line bg-white p-2.5 text-base"
                />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving || !draft.location.trim()}
                  className={btn.primary}
                >
                  {t(saving ? "Saving…" : "Send proposal")}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  className={btn.ghost}
                  onClick={() => {
                    setDraft(null)
                    setError("")
                  }}
                >
                  {t("Cancel")}
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
    </Card>
  )
}

function AppointmentDetails({ title, time, location, note }) {
  return (
    <div className="space-y-1 rounded-xl bg-canvas p-4">
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="flex items-center gap-2 text-sm">
        <CalendarDays
          size={16}
          aria-hidden="true"
          className="shrink-0 text-navy"
        />{" "}
        {time}
      </p>
      <p className="flex items-start gap-2 text-sm">
        <MapPin
          size={16}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-navy"
        />
        <span className="min-w-0 break-words">{location}</span>
      </p>
      {note && <p className="text-sm text-slate2">{note}</p>}
    </div>
  )
}
