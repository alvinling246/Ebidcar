import { useState } from "react"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { rm } from "../data/demo.js"
import { btn } from "./primitives.jsx"

export function BuyerOffer({ car }) {
  const { offers, ME, role, respondOffer } = useApp()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const offer = offers?.[car.id]
  if (role !== "buyer" || offer?.to !== ME || offer?.status !== "sent")
    return null
  const respond = async (accept) => {
    setBusy(true)
    try {
      await respondOffer(car.id, accept)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mb-6 rounded-2xl border-2 border-navy bg-white p-6">
      <h2 className="text-xl font-bold">
        {t("The seller offered this car to you")}
      </h2>
      <p className="mt-2 text-slate2">
        {t(
          "Accept at {0} to reserve the car. The deposit is due within 24 hours.",
        ).replace("{0}", rm(offer.amount))}
      </p>
      <div className="mt-4 flex gap-3">
        <button
          disabled={busy}
          onClick={() => respond(true)}
          className={btn.primary}
        >
          {t("Accept offer")}
        </button>
        <button
          disabled={busy}
          onClick={() => respond(false)}
          className={btn.ghost}
        >
          {t("Decline offer")}
        </button>
      </div>
    </div>
  )
}
